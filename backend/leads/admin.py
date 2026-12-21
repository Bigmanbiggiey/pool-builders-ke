import csv

from django.contrib import admin
from django.http import HttpResponse

from .models import Lead

EXPORT_FIELDS = [
    "created_at", "source", "status", "pool_type", "shape", "size", "extras",
    "county_text", "page_url", "utm_source", "utm_medium", "utm_campaign", "notes", "design_code",
]


@admin.action(description="Export selected leads to CSV")
def export_csv(modeladmin, request, queryset):
    response = HttpResponse(content_type="text/csv")
    response["Content-Disposition"] = 'attachment; filename="spbk-leads.csv"'
    writer = csv.writer(response)
    writer.writerow(EXPORT_FIELDS)
    for lead in queryset:
        writer.writerow([getattr(lead, f) for f in EXPORT_FIELDS])
    return response


@admin.register(Lead)
class LeadAdmin(admin.ModelAdmin):
    list_display = ["created_at", "source", "pool_type", "size", "county_text", "status"]
    list_editable = ["status"]
    list_filter = ["status", "source", "created_at"]
    search_fields = ["county_text", "pool_type", "notes"]
    date_hierarchy = "created_at"
    readonly_fields = [
        "source", "pool_type", "shape", "size", "extras", "county_text", "page_url",
        "message_text", "utm_source", "utm_medium", "utm_campaign", "created_at",
    ]
    actions = [export_csv]

    def has_add_permission(self, request):
        return False
