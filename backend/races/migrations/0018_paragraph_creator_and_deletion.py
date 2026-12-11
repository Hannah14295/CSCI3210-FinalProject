from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("races", "0017_rename_race_is_deleated"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="paragraph",
            name="created_by",
            field=models.ForeignKey(
                blank=True, null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="custom_passages", to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddField(
            model_name="paragraph",
            name="is_deleted",
            field=models.BooleanField(default=False),
        ),
    ]
