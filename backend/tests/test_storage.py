from django.core.files.base import ContentFile

from core.storage import ViteAwareStaticFilesStorage


def test_vite_output_keeps_its_own_names(tmp_path):
    storage = ViteAwareStaticFilesStorage(location=tmp_path, base_url="/static/")
    # Vite chunks import each other by these exact names; renaming them loads the entry twice.
    assert storage.hashed_name("dist/assets/main-D1T51GFc.js") == "dist/assets/main-D1T51GFc.js"
    assert storage.hashed_name("dist/assets/main-7fFceDU7.css") == "dist/assets/main-7fFceDU7.css"
    assert storage.hashed_name("dist\\assets\\main-D1T51GFc.js") == "dist\\assets\\main-D1T51GFc.js"  # Windows


def test_django_files_are_still_hashed(tmp_path):
    storage = ViteAwareStaticFilesStorage(location=tmp_path, base_url="/static/")
    hashed = storage.hashed_name("admin/site.css", content=ContentFile(b"body{}")).replace("\\", "/")
    assert hashed.startswith("admin/site.") and hashed.endswith(".css") and hashed != "admin/site.css"
