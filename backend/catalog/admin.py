from django.contrib import admin

from .models import BuildStage, PoolType


@admin.register(PoolType)
class PoolTypeAdmin(admin.ModelAdmin):
    list_display = ["name", "typical_size", "price_from_kes", "price_on_request", "build_time", "order", "active"]
    list_editable = ["price_from_kes", "price_on_request", "build_time", "order", "active"]
    prepopulated_fields = {"slug": ["name"]}


@admin.register(BuildStage)
class BuildStageAdmin(admin.ModelAdmin):
    list_display = ["order", "title", "typical_duration"]
    list_editable = ["typical_duration"]
