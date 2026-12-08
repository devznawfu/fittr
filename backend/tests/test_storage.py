import io

from botocore.exceptions import ClientError
from flask import Flask

from app.services.s3_service import StorageService, storage_service


class FakeS3:
    def __init__(self, bucket_exists=True):
        self.calls = []
        self.bucket_exists = bucket_exists
        self.created = []
        self.head_calls = 0

    def head_bucket(self, Bucket):
        self.head_calls += 1
        if not self.bucket_exists:
            raise ClientError({"Error": {"Code": "404", "Message": "Not Found"}}, "HeadBucket")

    def create_bucket(self, Bucket):
        self.created.append(Bucket)
        self.bucket_exists = True

    def put_object(self, **kwargs):
        if not self.bucket_exists:
            raise ClientError({"Error": {"Code": "NoSuchBucket", "Message": "missing"}}, "PutObject")
        self.calls.append(kwargs)
        self.objects = getattr(self, "objects", {})
        self.objects[kwargs["Key"]] = kwargs["Body"]

    def get_object(self, Bucket, Key):
        return {"Body": io.BytesIO(self.objects[Key])}

    def generate_presigned_url(self, *args, **kwargs):
        return "http://minio:9000/bucket/key?X-Amz-Signature=abc"


def s3_storage(tmp_path, fake=None, **config):
    flask_app = Flask(__name__)
    flask_app.config.update(SECRET_KEY="test", S3_STORAGE_MODE="s3", LOCAL_UPLOAD_DIR=tmp_path, **config)
    service = StorageService(flask_app)
    service.s3_client = fake or FakeS3()
    return service


def test_no_encryption_header_by_default(tmp_path):
    # MinIO without a KMS key rejects any ServerSideEncryption header, which
    # made every upload on the Docker stack fail with a 500.
    service = s3_storage(tmp_path)
    service.upload_file(b"img", "raw/u/i.png")
    assert "ServerSideEncryption" not in service.s3_client.calls[0]


def test_encryption_header_sent_when_configured(tmp_path):
    service = s3_storage(tmp_path, S3_SERVER_SIDE_ENCRYPTION="AES256")
    service.upload_file(b"img", "raw/u/i.png")
    assert service.s3_client.calls[0]["ServerSideEncryption"] == "AES256"


def test_missing_bucket_is_created_once_on_minio(tmp_path):
    # Nothing in docker compose creates the bucket, so the first upload on a
    # fresh MinIO failed with NoSuchBucket.
    fake = FakeS3(bucket_exists=False)
    service = s3_storage(tmp_path, fake, S3_ENDPOINT_URL="http://minio:9000", S3_BUCKET_NAME="fittr-garments")
    service.upload_file(b"a", "raw/u/a.png")
    service.upload_file(b"b", "raw/u/b.png")
    assert fake.created == ["fittr-garments"]
    assert fake.head_calls == 1
    assert len(fake.calls) == 2


def test_missing_bucket_is_not_created_on_real_s3(tmp_path):
    fake = FakeS3(bucket_exists=False)
    service = s3_storage(tmp_path, fake)
    try:
        service.upload_file(b"a", "raw/u/a.png")
    except ClientError:
        pass
    assert fake.created == []


def test_s3_mode_links_go_through_the_api_not_minio(tmp_path):
    # http://minio:9000 only resolves inside docker; the browser must get a
    # link to our own API (the hub), which reads the bytes from storage.
    service = s3_storage(tmp_path, S3_ENDPOINT_URL="http://minio:9000")
    url = service.generate_signed_url("processed/u/i.png")
    assert url.startswith("/api/items/media/processed/u/i.png?expires=")
    assert "minio" not in url


def test_media_endpoint_serves_s3_objects(client, monkeypatch):
    fake = FakeS3()
    monkeypatch.setattr(storage_service, "mode", "s3")
    monkeypatch.setattr(storage_service, "s3_client", fake)
    monkeypatch.setattr(storage_service, "create_missing_bucket", False)
    storage_service.upload_file(b"PNG-bytes", "processed/u/i.png")
    url = storage_service.generate_signed_url("processed/u/i.png")
    res = client.get(url)
    assert res.status_code == 200
    assert res.mimetype == "image/png"
    assert res.data == b"PNG-bytes"
    assert client.get(url.replace("sig=", "sig=0")).status_code == 403


def test_the_s3_client_gives_up_in_seconds(tmp_path):
    """boto3's defaults (60 s connect, legacy retries) made one upload to a
    silent MinIO hang for 111 s (measured)."""
    flask_app = Flask(__name__)
    flask_app.config.update(SECRET_KEY="test", S3_STORAGE_MODE="s3", LOCAL_UPLOAD_DIR=tmp_path,
                            S3_ENDPOINT_URL="http://10.255.255.1:9000",
                            AWS_ACCESS_KEY_ID="x", AWS_SECRET_ACCESS_KEY="y")
    cfg = StorageService(flask_app).s3_client.meta.config
    assert cfg.connect_timeout <= 3 and cfg.read_timeout <= 10
    assert cfg.retries["total_max_attempts"] <= 2


def test_storage_down_on_upload_is_a_503_and_saves_nothing(client, auth_headers, monkeypatch):
    from pathlib import Path
    from app.models.item import Item
    from app.models.job import AsyncJob

    def down(*args, **kwargs):
        raise ConnectionError("storage unreachable")

    monkeypatch.setattr(storage_service, "upload_file", down)
    photo = (Path(__file__).parent / "fixtures" / "garments" / "jeans.jpg").read_bytes()
    resp = client.post("/api/items", headers={"Authorization": auth_headers["Authorization"]},
                       data={"file": (io.BytesIO(photo), "jeans.jpg")}, content_type="multipart/form-data")
    assert resp.status_code == 503
    assert resp.get_json()["error"]["code"] == "STORAGE_UNAVAILABLE"
    assert Item.query.count() == 0 and AsyncJob.query.count() == 0
