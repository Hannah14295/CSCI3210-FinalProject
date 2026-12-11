from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("races", "0016_race_is_deleated"),
    ]

    operations = [
        migrations.RenameField(
            model_name="race",
            old_name="is_deleated",
            new_name="is_deleted",
        ),
    ]
