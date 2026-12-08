import os
import hmac
import hashlib
import time
from pathlib import Path
from typing import Optional
from flask import current_app

class StorageService:
    """
    S3-compatible Object Storage Service with secure temporary signed URLs.
    Supports AWS S3 / MinIO, with a local filesystem fallback that implements
    the identical temporary HMAC-signed URL pattern to preserve privacy.
    """
    def __init__(self, app=None):
        self.app = app
        if app:
            self.init_app(app)

    def init_app(self, app):
        self.mode = app.config.get("S3_STORAGE_MODE", "local")
        self.bucket = app.config.get("S3_BUCKET_NAME", "fittr-garment-storage")
        self.local_dir = Path(app.config.get("LOCAL_UPLOAD_DIR", Path(app.root_path) / "uploads"))
        self.local_dir.mkdir(parents=True, exist_ok=True)
        self.secret_key = app.config["SECRET_KEY"]
        # Optional ServerSideEncryption header (e.g. "AES256"). Unset by default:
        # MinIO without a KMS key rejects it, and AWS S3 already encrypts every
        # new object with SSE-S3 when the header is absent.
        self.server_side_encryption = app.config.get("S3_SERVER_SIDE_ENCRYPTION") or None
        # Only a dev store (MinIO / LocalStack, i.e. a custom endpoint) gets its
        # bucket created on demand; on real AWS a missing bucket is a config
        # error and must fail loudly.
        self.create_missing_bucket = bool(app.config.get("S3_ENDPOINT_URL"))
        self._bucket_checked = False

        self.s3_client = None
        if self.mode == "s3":
            try:
                import boto3
                from botocore.config import Config as BotoConfig
                endpoint = app.config.get("S3_ENDPOINT_URL")
                self.s3_client = boto3.client(
                    "s3",
                    aws_access_key_id=app.config.get("AWS_ACCESS_KEY_ID"),
                    aws_secret_access_key=app.config.get("AWS_SECRET_ACCESS_KEY"),
                    region_name=app.config.get("AWS_REGION", "us-east-1"),
                    endpoint_url=endpoint if endpoint else None,
                    # Never hang a request on a silent store: boto3's defaults
                    # (60 s connect, legacy retries) took 111 s per upload.
                    config=BotoConfig(connect_timeout=3, read_timeout=10,
                                      retries={"total_max_attempts": 2, "mode": "standard"}),
                )
            except Exception as e:
                app.logger.warning(f"Failed to initialize boto3 S3 client ({e}). Falling back to local storage.")
                self.mode = "local"

    def _ensure_bucket(self) -> None:
        """Once per process: create the bucket on a dev store if it is missing.
        New MinIO buckets are private, so images stay reachable only through
        signed URLs (CLAUDE.md section 11)."""
        if self._bucket_checked or not self.create_missing_bucket:
            return
        from botocore.exceptions import ClientError
        try:
            self.s3_client.head_bucket(Bucket=self.bucket)
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") not in ("404", "NoSuchBucket", "NotFound"):
                raise
            try:
                self.s3_client.create_bucket(Bucket=self.bucket)
            except ClientError as create_exc:
                # Another process created it first.
                if create_exc.response.get("Error", {}).get("Code") not in (
                        "BucketAlreadyOwnedByYou", "BucketAlreadyExists"):
                    raise
        self._bucket_checked = True

    def upload_file(self, file_bytes: bytes, key: str, content_type: str = "image/png") -> str:
        """Uploads file bytes to storage under the given key."""
        if self.mode == "s3" and self.s3_client:
            self._ensure_bucket()
            extra = {"ServerSideEncryption": self.server_side_encryption} if self.server_side_encryption else {}
            self.s3_client.put_object(
                Bucket=self.bucket,
                Key=key,
                Body=file_bytes,
                ContentType=content_type,
                **extra,
            )
            return key
        else:
            # Local private storage
            target_path = self.local_dir / key
            target_path.parent.mkdir(parents=True, exist_ok=True)
            with open(target_path, "wb") as f:
                f.write(file_bytes)
            return key

    def get_file_bytes(self, key: str) -> Optional[bytes]:
        """Reads file bytes from storage."""
        if self.mode == "s3" and self.s3_client:
            try:
                resp = self.s3_client.get_object(Bucket=self.bucket, Key=key)
                return resp["Body"].read()
            except Exception:
                return None
        else:
            target_path = self.local_dir / key
            if target_path.exists():
                with open(target_path, "rb") as f:
                    return f.read()
            return None

    def delete_file(self, key: str) -> bool:
        """Deletes object from storage."""
        if not key:
            return False
        if self.mode == "s3" and self.s3_client:
            try:
                self.s3_client.delete_object(Bucket=self.bucket, Key=key)
                return True
            except Exception:
                return False
        else:
            target_path = self.local_dir / key
            if target_path.exists():
                try:
                    target_path.unlink()
                    return True
                except Exception:
                    return False
            return False

    def delete_user_files(self, user_id: str) -> int:
        """Removes every stored object of one user: raw/<user>/ and
        processed/<user>/ (account deletion). Returns how many were removed."""
        if not user_id or "/" in user_id or user_id in (".", ".."):
            return 0
        removed = 0
        for prefix in (f"raw/{user_id}/", f"processed/{user_id}/"):
            if self.mode == "s3" and self.s3_client:
                try:
                    paginator = self.s3_client.get_paginator("list_objects_v2")
                    for page in paginator.paginate(Bucket=self.bucket, Prefix=prefix):
                        keys = [{"Key": obj["Key"]} for obj in page.get("Contents", [])]
                        if keys:
                            self.s3_client.delete_objects(Bucket=self.bucket, Delete={"Objects": keys})
                            removed += len(keys)
                except Exception:
                    current_app.logger.warning(f"Storage: could not remove {prefix}", exc_info=True)
            else:
                folder = self.local_dir / prefix
                if folder.is_dir():
                    import shutil
                    removed += sum(1 for f in folder.rglob("*") if f.is_file())
                    shutil.rmtree(folder, ignore_errors=True)
        return removed

    def generate_signed_url(self, key: str, expires_in: int = 3600) -> str:
        """
        Temporary HMAC-signed link to our own API:
        `/api/items/media/<key>?expires=...&sig=...`. The media endpoint reads the
        bytes from whichever store is active (S3/MinIO or local disk).

        The browser never gets a direct storage link: the hub serves the image
        (CLAUDE.md section 2.4), the bucket stays private, and a docker-internal
        endpoint such as http://minio:9000 never reaches the browser, where it
        would not resolve.
        """
        if not key:
            return ""

        expires = int(time.time()) + expires_in
        sig_data = f"{key}:{expires}".encode("utf-8")
        signature = hmac.new(self.secret_key.encode("utf-8"), sig_data, hashlib.sha256).hexdigest()
        return f"/api/items/media/{key}?expires={expires}&sig={signature}"

    def verify_signed_url(self, key: str, expires: int, signature: str) -> bool:
        """Verifies local HMAC signature and expiration."""
        if time.time() > expires:
            return False
        sig_data = f"{key}:{expires}".encode("utf-8")
        expected = hmac.new(self.secret_key.encode("utf-8"), sig_data, hashlib.sha256).hexdigest()
        return hmac.compare_digest(signature, expected)

storage_service = StorageService()
