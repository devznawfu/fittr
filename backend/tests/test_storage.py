from botocore.exceptions import ClientError
from flask import Flask

from app.services.s3_service import StorageService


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
