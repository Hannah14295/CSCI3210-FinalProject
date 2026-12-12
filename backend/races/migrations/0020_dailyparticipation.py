from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import migrations, models
from django.db.models.functions import TruncDate
import django.db.models.deletion


def backfill_participation(apps, schema_editor):
    Participant = apps.get_model("races", "RaceParticipant")
    Participation = apps.get_model("races", "DailyParticipation")
    database = schema_editor.connection.alias
    days = (
        Participant.objects.using(database).filter(finished_at__isnull=False)
        .annotate(day=TruncDate("finished_at", tzinfo=ZoneInfo(settings.TIME_ZONE)))
        .order_by().values_list("player_id", "day").distinct()
    )
    Participation.objects.using(database).bulk_create(
        [Participation(player_id=player_id, date=day) for player_id, day in days],
        ignore_conflicts=True, batch_size=1000,
    )


class Migration(migrations.Migration):
    dependencies = [
        ("races", "0019_passagefavorite"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="DailyParticipation",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("date", models.DateField()),
                ("player", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="participation_days", to=settings.AUTH_USER_MODEL)),
            ],
            options={
                "ordering": ["date"],
                "constraints": [models.UniqueConstraint(fields=("player", "date"), name="unique_player_participation_day")],
            },
        ),
        migrations.RunPython(backfill_participation, migrations.RunPython.noop),
    ]
