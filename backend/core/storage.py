from whitenoise.storage import CompressedManifestStaticFilesStorage


class ViteAwareStaticFilesStorage(CompressedManifestStaticFilesStorage):
    """Hash Django's own static files, but keep Vite's output (static/dist/) under its own names.

    Vite already puts a content hash in every file name, and its chunks import each other by those
    names. If Django renamed them again, the page would load `main-X.<django-hash>.js` while the
    island chunks import `main-X.js`: the browser treats them as two modules and runs the entry twice.
    """

    def hashed_name(self, name, content=None, filename=None):
        # collectstatic passes OS paths, so on Windows this arrives as "dist\\assets\\…".
        if name.replace("\\", "/").startswith("dist/"):
            return name
        return super().hashed_name(name, content, filename)
