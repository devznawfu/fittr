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
        self.secret_key = app.config.get("SECRET_KEY", "fittr-secret")

        self.s3_client = None
        if self.mode == "s3":
            try:
                import boto3
                endpoint = app.config.get("S3_ENDPOINT_URL")
                self.s3_client = boto3.client(
                    "s3",
                    aws_access_key_id=app.config.get("AWS_ACCESS_KEY_ID"),
                    aws_secret_access_key=app.config.get("AWS_SECRET_ACCESS_KEY"),
                    region_name=app.config.get("AWS_REGION", "us-east-1"),
                    endpoint_url=endpoint if endpoint else None
                )
            except Exception as e:
                app.logger.warning(f"Failed to initialize boto3 S3 client ({e}). Falling back to local storage.")
                self.mode = "local"

    def upload_file(self, file_bytes: bytes, key: str, content_type: str = "image/png") -> str:
        """Uploads file bytes to storage under the given key."""
        if self.mode == "s3" and self.s3_client:
            self.s3_client.put_object(
                Bucket=self.bucket,
                Key=key,
                Body=file_bytes,
                ContentType=content_type,
                ServerSideEncryption="AES256"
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

    def generate_signed_url(self, key: str, expires_in: int = 3600) -> str:
        """
        Generates a temporary signed URL. No public access allowed.
        For S3: returns presigned GET URL.
        For Local: returns HMAC-signed endpoint URL `/api/items/media/<key>?expires=...&sig=...`
        """
        if not key:
            return ""

        if self.mode == "s3" and self.s3_client:
            try:
                return self.s3_client.generate_presigned_url(
                    "get_object",
                    Params={"Bucket": self.bucket, "Key": key},
                    ExpiresIn=expires_in
                )
            except Exception:
                pass

        # Local HMAC signature generator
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
