import base64
import binascii
import io
import re
from urllib.parse import urlsplit

from django.core.files.base import ContentFile
from PIL import Image, UnidentifiedImageError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from leads.api import LeadRateThrottle

from .models import CODE, PoolDesign
from .spec import read

# The picture arrives as a data URL from the 3D view's photo mode (about 1200 px wide, JPEG).
PICTURE = re.compile(r"^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$")
MAX_PICTURE_CHARS = 2_000_000  # about 1.5 MB of image before decoding
MAX_SIDE = 4096  # refuse anything bigger before Pillow decodes it
PICTURE_WIDTH = 1200


class DesignRateThrottle(LeadRateThrottle):
    scope = "designs"


def same_site(request) -> bool:
    """Saves come only from our own pages: the Origin header (or the Referer, where a browser leaves
    Origin out) must name this host. Stops other sites filling the table through visitors' browsers."""
    source = request.META.get("HTTP_ORIGIN") or request.META.get("HTTP_REFERER") or ""
    return bool(source) and urlsplit(source).netloc == request.get_host()


def picture_file(data_url: str) -> ContentFile | None:
    """Re-encodes the picture with Pillow (only pixels are kept), at most 1200 px wide, as JPEG."""
    m = PICTURE.match(data_url) if len(data_url) <= MAX_PICTURE_CHARS else None
    if not m:
        return None
    try:
        raw = base64.b64decode(m[2], validate=True)
        with Image.open(io.BytesIO(raw)) as img:
            if img.format not in ("PNG", "JPEG", "WEBP") or max(img.size) > MAX_SIDE:
                return None
            img.load()
            rgb = img.convert("RGB")
    except (binascii.Error, UnidentifiedImageError, OSError, Image.DecompressionBombError):
        return None
    if rgb.width > PICTURE_WIDTH:
        rgb = rgb.resize((PICTURE_WIDTH, round(rgb.height * PICTURE_WIDTH / rgb.width)), Image.Resampling.LANCZOS)
    out = io.BytesIO()
    rgb.save(out, "JPEG", quality=82, optimize=True, progressive=True)
    return ContentFile(out.getvalue())


class DesignCreateView(APIView):
    """POST {code, query, picture?}. Saving the same design again is fine (WhatsApp, then Share):
    it may add the picture if the design has none yet. A code already holding another design is refused."""

    throttle_classes = [DesignRateThrottle]

    def post(self, request):
        if not same_site(request):
            return Response({"detail": "Saves only come from this site."}, status=status.HTTP_403_FORBIDDEN)
        data = request.data if isinstance(request.data, dict) else {}
        code, query, picture = data.get("code"), data.get("query"), data.get("picture")
        if not isinstance(code, str) or not CODE.match(code):
            return Response({"code": "12 letters and digits."}, status=status.HTTP_400_BAD_REQUEST)
        if not isinstance(query, str) or len(query) > 1200:
            return Response({"query": "Not a design."}, status=status.HTTP_400_BAD_REQUEST)
        shared = read(query)
        if shared is None:
            return Response({"query": "Not a design."}, status=status.HTTP_400_BAD_REQUEST)
        image = None
        if picture is not None:
            image = picture_file(picture) if isinstance(picture, str) else None
            if image is None:
                return Response({"picture": "A PNG, JPEG or WebP picture, up to 4096 px."}, status=status.HTTP_400_BAD_REQUEST)

        design = PoolDesign.objects.filter(code=code).first()
        if design and design.query != shared.query:
            return Response({"code": "Taken."}, status=status.HTTP_409_CONFLICT)
        created = design is None
        if created:
            design = PoolDesign(code=code, query=shared.query)
        if image and not design.picture:
            design.picture.save(f"{code}.jpg", image, save=False)
        design.save()
        return Response({"code": code, "url": design.get_absolute_url()},
                        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
