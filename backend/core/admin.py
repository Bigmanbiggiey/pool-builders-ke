from django.contrib import admin

from .models import SiteSettings

admin.site.site_header = "SPBK website admin"
admin.site.site_title = "SPBK admin"
admin.site.index_title = "Content and leads"


@admin.register(SiteSettings)
class SiteSettingsAdmin(admin.ModelAdmin):
    fieldsets = [
        ("Business", {"fields": ["business_name", "short_name", "tagline", "coverage"]}),
        ("Contact", {"fields": ["phone_display", "whatsapp_number", "email", "address", "hours"]}),
        (
            "Trust (empty fields stay hidden on the site)",
            {
                "fields": [
                    "nca_reg_no",
                    "google_rating",
                    "google_review_count",
                    "google_profile_url",
                    "warranty_years",
                    "warranty_note",
                    "site_visit_is_free",
                ]
            },
        ),
        ("Social", {"fields": ["tiktok_url", "x_url", "tiktok_likes_display"]}),
    ]

    def has_add_permission(self, request):
        return not SiteSettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False
