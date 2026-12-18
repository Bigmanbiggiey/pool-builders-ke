"""Create the Owner and Editor groups (PLAN-ADMIN.md §5a). The dev team are superusers."""

from django.db import migrations


def create_groups(apps, schema_editor):
    Group = apps.get_model("auth", "Group")
    for name in ("Owner", "Editor"):
        Group.objects.get_or_create(name=name)


class Migration(migrations.Migration):
    dependencies = [("studio", "0001_initial"), ("auth", "0012_alter_user_first_name_max_length")]
    operations = [migrations.RunPython(create_groups, migrations.RunPython.noop)]
