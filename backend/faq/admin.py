from django.contrib import admin

from .models import FAQ


@admin.register(FAQ)
class FAQAdmin(admin.ModelAdmin):
    list_display = ["question", "order", "show_on_home", "published"]
    list_editable = ["order", "show_on_home", "published"]
