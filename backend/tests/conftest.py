import pytest
from django.core.cache import cache


@pytest.fixture(autouse=True)
def _clean_cache(settings):
    settings.ALLOWED_HOSTS = ["testserver", "localhost"]
    settings.DJANGO_VITE = {"default": {**settings.DJANGO_VITE["default"], "dev_mode": True}}
    cache.clear()
    yield
    cache.clear()
