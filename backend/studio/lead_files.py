"""The builder's files on a lead: survey PDFs and site photos. Checked by content, not by name:
a PDF must start like one; a photo must open in Pillow, and is re-saved as WebP with no metadata
(phone photos carry GPS). Stored privately; only Owners can open them."""

from io import BytesIO
from pathlib import PurePosixPath
from uuid import uuid4

from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError

from leads.models import LeadFile

from .images import HEIF_MESSAGE, is_heif

MAX_BYTES = 20 * 1024 * 1024
MAX_FILES = 30
MAX_SIDE = 2400
PHOTO_FORMATS = {"JPEG", "PNG", "WEBP", "MPO"}


def _clean_name(name: str) -> str:
    stem = PurePosixPath(name.replace("\\", "/")).name
    return "".join(c for c in stem if c.isalnum() or c in " ._-()")[:120] or "file"


def save_lead_file(lead, upload, user) -> LeadFile:
    if lead.files.count() >= MAX_FILES:
        raise ValidationError(f"Up to {MAX_FILES} files on one lead.")
    if upload.size > MAX_BYTES:
        raise ValidationError("Files up to 20 MB.")
    name = _clean_name(upload.name)
    head = upload.read(5)
    upload.seek(0)
    if head == b"%PDF-":
        kind, content, ext = "survey", ContentFile(upload.read()), "pdf"
    else:
        if is_heif(upload):
            raise ValidationError(HEIF_MESSAGE)
        try:
            with Image.open(upload) as img:
                if img.format not in PHOTO_FORMATS:
                    raise ValidationError("A survey PDF, or a JPG, PNG or WebP photo.")
                img = ImageOps.exif_transpose(img)
                img.thumbnail((MAX_SIDE, MAX_SIDE))
                rgb = img.convert("RGB")
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
            raise ValidationError("A survey PDF, or a JPG, PNG or WebP photo.") from None
        out = BytesIO()
        rgb.save(out, "WEBP", quality=82, method=4, exif=b"")
        kind, content, ext = "photo", ContentFile(out.getvalue()), "webp"
    f = LeadFile(lead=lead, kind=kind, name=name, size=content.size, uploaded_by=user)
    f.file.save(f"{uuid4().hex}.{ext}", content, save=False)
    f.save()
    return f
