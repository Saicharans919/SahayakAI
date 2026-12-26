"""Memory-safe bounded multipart upload reader for audio & document files."""

from fastapi import UploadFile, status

from app.core.exceptions import SahayakError

DEFAULT_MAX_AUDIO_BYTES = 10 * 1024 * 1024  # 10 MB
DEFAULT_MAX_DOCUMENT_BYTES = 10 * 1024 * 1024  # 10 MB
_CHUNK_BYTES = 64 * 1024  # 64 KB chunks


async def read_bounded_upload(
    file: UploadFile,
    *,
    max_bytes: int,
    media_label_en: str = "file",
    media_label_te: str = "ఫైల్",
    media_label_hi: str = "फ़ाइल",
    error_code: str = "PAYLOAD_TOO_LARGE",
) -> bytes:
    """Read an UploadFile in chunks and abort early with HTTP 413 if it exceeds max_bytes."""
    buf = bytearray()
    while True:
        chunk = await file.read(_CHUNK_BYTES)
        if not chunk:
            break
        buf.extend(chunk)
        if len(buf) > max_bytes:
            limit_mb = max(1, round(max_bytes / (1024 * 1024)))
            raise SahayakError(
                code=error_code,
                message_en=f"Uploaded {media_label_en} exceeds the {limit_mb} MB limit.",
                message_te=f"అప్‌లోడ్ చేసిన {media_label_te} {limit_mb} MB పరిమితిని మించింది.",
                message_hi=f"अपलोड की गई {media_label_hi} {limit_mb} MB की सीमा से बड़ी है।",
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                details={"max_bytes": max_bytes},
            )
    return bytes(buf)
