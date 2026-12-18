from django.contrib import admin

from .models import County


@admin.register(County)
class CountyAdmin(admin.ModelAdmin):
    list_display = ["name", "code", "region", "towns", "featured", "published"]
    list_editable = ["featured", "published"]
    list_filter = ["region", "featured", "published"]
    search_fields = ["name", "towns"]
    prepopulated_fields = {"slug": ["name"]}
