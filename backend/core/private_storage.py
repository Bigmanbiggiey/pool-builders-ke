"""Private files (the builder's survey PDFs and site photos on a lead): stored outside MEDIA_ROOT, so
the web server never serves them. Studio's Owner-only view streams them after checking the role."""

import os

from django.conf import settings
from django.core.files.storage import FileSystemStorage


class PrivateStorage(FileSystemStorage):
    """PRIVATE_ROOT, read each time (so tests and deploys can move it), and no URL: never linked."""

    def __init__(self):
        super().__init__(base_url=None)

    @property
    def base_location(self):
        return settings.PRIVATE_ROOT

    @property
    def location(self):
        return os.path.abspath(self.base_location)

    def url(self, name):
        raise ValueError("Private files have no URL: Studio serves them to Owners.")


private_storage = PrivateStorage()


def get_private_storage():
    return private_storage
