from django.core.management import call_command
from django.db import migrations


def create_cache_table(apps, schema_editor):
    # Table for the shared DatabaseCache (settings.CACHES). Safe to run again: it skips existing tables.
    call_command("createcachetable", database=schema_editor.connection.alias, verbosity=0)


class Migration(migrations.Migration):
    dependencies = [("core", "0002_seed_content")]

    operations = [migrations.RunPython(create_cache_table, migrations.RunPython.noop)]
