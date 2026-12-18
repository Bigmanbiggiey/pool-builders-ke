from django.contrib.admin.apps import AdminConfig


class DevAdminConfig(AdminConfig):
    """Django admin for the dev team only. SPBK staff use the Studio."""

    default_site = "spbk.admin_site.DevAdminSite"
