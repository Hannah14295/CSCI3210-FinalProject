from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("races", "0018_paragraph_creator_and_deletion"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="PassageFavorite",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("player", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="passage_favorites", to=settings.AUTH_USER_MODEL)),
                ("paragraph", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="favorites", to="races.paragraph")),
            ],
            options={
                "constraints": [models.UniqueConstraint(fields=("player", "paragraph"), name="unique_player_passage_favorite")],
            },
        ),
    ]
