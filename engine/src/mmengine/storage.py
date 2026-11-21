"""Read-only access to the Backblaze B2 bucket that holds the landed NSE files.

InsideMarket reads the same bucket EulerLab writes, and only reads it. Use a
B2 application key made for InsideMarket that is **read-only** and scoped to
the bucket (and ideally to the `nse/` prefix), never EulerLab's write key.

Settings, all from the environment (never from a committed file):

    MM_B2_KEY_ID, MM_B2_APP_KEY   the read-only key            (secret)
    MM_B2_BUCKET                  bucket name, default eulerdata
    MM_B2_ENDPOINT                default https://s3.us-west-004.backblazeb2.com
    MM_B2_PREFIX                  key prefix, default nse/
    MM_NO_CLOUD=1                 read local disk only (tests, offline work)
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache

KEY_ID_ENV = "MM_B2_KEY_ID"
APP_KEY_ENV = "MM_B2_APP_KEY"


class MissingCredentials(RuntimeError):
    """The read-only key is not set."""


@dataclass(frozen=True)
class StorageConfig:
    bucket: str
    endpoint_url: str
    prefix: str


def config_from_env() -> StorageConfig:
    return StorageConfig(
        bucket=os.environ.get("MM_B2_BUCKET", "").strip() or "eulerdata",
        endpoint_url=os.environ.get("MM_B2_ENDPOINT", "").strip() or "https://s3.us-west-004.backblazeb2.com",
        prefix=os.environ.get("MM_B2_PREFIX", "nse/"),
    )


def configured() -> bool:
    return bool(os.environ.get(KEY_ID_ENV, "").strip() and os.environ.get(APP_KEY_ENV, "").strip())


class ReadOnlyStore:
    """get / list / any_under over S3-compatible storage. No write methods exist."""

    def __init__(self, config: StorageConfig, *, connect_timeout_s: int = 10, read_timeout_s: int = 30) -> None:
        if not configured():
            raise MissingCredentials(f"{KEY_ID_ENV} and {APP_KEY_ENV} must be set")
        import boto3
        from botocore.config import Config as BotoConfig

        self._client = boto3.client(
            "s3",
            endpoint_url=config.endpoint_url,
            aws_access_key_id=os.environ[KEY_ID_ENV].strip(),
            aws_secret_access_key=os.environ[APP_KEY_ENV].strip(),
            config=BotoConfig(
                connect_timeout=connect_timeout_s,
                read_timeout=read_timeout_s,
                retries={"total_max_attempts": 3, "mode": "standard"},
                max_pool_connections=16,
            ),
        )
        self._bucket = config.bucket

    def get(self, key: str) -> bytes:
        body = self._client.get_object(Bucket=self._bucket, Key=key)["Body"].read()
        return bytes(body)

    def list_sizes(self, prefix: str) -> dict[str, int]:
        sizes: dict[str, int] = {}
        token: str | None = None
        while True:
            kwargs: dict[str, object] = {"Bucket": self._bucket, "Prefix": prefix, "MaxKeys": 1000}
            if token:
                kwargs["ContinuationToken"] = token
            response = self._client.list_objects_v2(**kwargs)
            for item in response.get("Contents", []):
                if isinstance(item.get("Key"), str) and isinstance(item.get("Size"), int):
                    sizes[item["Key"]] = item["Size"]
            if not response.get("IsTruncated"):
                return sizes
            token = response.get("NextContinuationToken")

    def any_under(self, prefix: str) -> bool:
        response = self._client.list_objects_v2(Bucket=self._bucket, Prefix=prefix, MaxKeys=1)
        return bool(response.get("Contents"))


@lru_cache(maxsize=1)
def store_and_config() -> tuple[ReadOnlyStore, StorageConfig]:
    config = config_from_env()
    return ReadOnlyStore(config), config
