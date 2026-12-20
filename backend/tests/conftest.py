import pytest
from django.core.cache import cache


@pytest.fixture(autouse=True)
def _clean_cache(request, settings):
    settings.ALLOWED_HOSTS = ["testserver", "localhost"]
    settings.DJANGO_VITE = {"default": {**settings.DJANGO_VITE["default"], "dev_mode": True}}
    # The cache lives in the database, so only tests that use the database can (and need to) clear it.
    uses_db = request.node.get_closest_marker("django_db") or {"db", "client", "admin_client"} & set(request.fixturenames)
    if uses_db:
        request.getfixturevalue("db")
        cache.clear()
    yield
    if uses_db:
        cache.clear()
