"""Photo handling for uploads: fix rotation, strip all metadata (GPS!), cap the size,
save as WebP, and make smaller copies for srcset."""

from io import BytesIO
from pathlib import PurePosixPath
from uuid import uuid4

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_SIDE = 2400
VARIANT_WIDTHS = (480, 960, 1600)
ACCEPTED = {"JPEG", "PNG", "WEBP", "MPO"}  # MPO = some phone JPEGs


def _webp(img: Image.Image, quality: int = 82) -> bytes:
    out = BytesIO()
    # A fresh RGB image has no EXIF/XMP/ICC GPS blocks; exif=b"" makes sure none is written.
    img.save(out, "WEBP", quality=quality, method=4, exif=b"")
    return out.getvalue()


def process_upload(upload, folder: str = "projects/stages") -> dict:
    """Returns {"name", "width", "height", "variants"} for a stored, cleaned WebP."""
    if upload.size > settings.STUDIO_MAX_UPLOAD_MB * 1024 * 1024:
        raise ValidationError(f"That photo is bigger than {settings.STUDIO_MAX_UPLOAD_MB} MB.")
    try:
        src = Image.open(upload)
        src.load()
    except (UnidentifiedImageError, OSError) as exc:
        raise ValidationError("That file isn’t a photo we can read. Use JPG, PNG or WebP.") from exc
    if src.format not in ACCEPTED:
        raise ValidationError("Use JPG, PNG or WebP photos.")

    img = ImageOps.exif_transpose(src)  # apply the camera's rotation before dropping EXIF
    img = img.convert("RGB")
    clean = Image.new("RGB", img.size)
    clean.paste(img)  # copies pixels only: no metadata survives
    clean.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)

    stem = uuid4().hex[:16]
    name = default_storage.save(str(PurePosixPath(folder) / f"{stem}.webp"), ContentFile(_webp(clean)))
    variants = {}
    for w in VARIANT_WIDTHS:
        if w >= clean.width:
            continue
        v = clean.copy()
        v.thumbnail((w, MAX_SIDE), Image.Resampling.LANCZOS)
        variants[str(w)] = default_storage.save(str(PurePosixPath(folder) / f"{stem}-{w}.webp"), ContentFile(_webp(v, 78)))
    return {"name": name, "width": clean.width, "height": clean.height, "variants": variants}


def delete_with_variants(name: str, variants: dict) -> None:
    for path in [name, *variants.values()]:
        if path and default_storage.exists(path):
            default_storage.delete(path)
