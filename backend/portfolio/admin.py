from django.contrib import admin

from .models import NamedClient, Project, ProjectImage, Testimonial


class ProjectImageInline(admin.TabularInline):
    model = ProjectImage
    extra = 1


@admin.register(Project)
class ProjectAdmin(admin.ModelAdmin):
    list_display = ["title", "county", "pool_type", "weeks_on_site", "featured", "published"]
    list_editable = ["featured", "published"]
    list_filter = ["pool_type", "county", "published"]
    search_fields = ["title"]
    prepopulated_fields = {"slug": ["title"]}
    autocomplete_fields = ["county"]
    inlines = [ProjectImageInline]


@admin.register(Testimonial)
class TestimonialAdmin(admin.ModelAdmin):
    list_display = ["name", "county", "consent_given", "published"]
    list_editable = ["published"]

    def save_model(self, request, obj, form, change):
        if not obj.consent_given:
            obj.published = False
        super().save_model(request, obj, form, change)


@admin.register(NamedClient)
class NamedClientAdmin(admin.ModelAdmin):
    list_display = ["name", "permission_given", "order"]
    list_editable = ["permission_given", "order"]
