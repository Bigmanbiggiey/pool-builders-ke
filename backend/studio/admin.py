from django.contrib import admin

from .models import ChangeLog, DigestLog, Invite


@admin.register(ChangeLog)
class ChangeLogAdmin(admin.ModelAdmin):
    list_display = ["created_at", "user", "summary"]
    list_filter = ["user"]
    search_fields = ["summary"]
    readonly_fields = ["created_at", "user", "summary", "url"]


@admin.register(Invite)
class InviteAdmin(admin.ModelAdmin):
    list_display = ["email", "role", "created_by", "created_at", "used_at"]
    readonly_fields = ["token", "created_at", "used_at"]


@admin.register(DigestLog)
class DigestLogAdmin(admin.ModelAdmin):
    list_display = ["day", "sent_at", "lead_count", "skipped", "recipients"]
