from django.conf import settings
from django.core.validators import MinLengthValidator, RegexValidator
from django.db import models

class Paragraph(models.Model):
    """A saved passage that players will type during a race."""

    title = models.CharField(max_length=100)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="custom_passages",
    )
    is_deleted = models.BooleanField(default=False)
    text = models.TextField(
        max_length=2000,
        validators=[
            MinLengthValidator(20),
            RegexValidator(r"\S", "The paragraph must contain non-whitespace text."),
        ],
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return self.title


class PassageFavorite(models.Model):
    player = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="passage_favorites",
    )
    paragraph = models.ForeignKey(
        Paragraph,
        on_delete=models.CASCADE,
        related_name="favorites",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["player", "paragraph"],
                name="unique_player_passage_favorite",
            )
        ]


class DailyParticipation(models.Model):
    """One particpation record per player per day."""

    player = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="particpation_days"
    )
    date = models.DateField()

    class Meta:
        ordering = ["date"]
        constraints = [
            models.UniqueConstraint(
                fields=["player", "date"],
                name="unique_player_participation_day",
            ),
        ]


class DailyChallenge(models.Model):
    date = models.DateField(unique=True)
    paragraph = models.ForeignKey(
        Paragraph,
        on_delete=models.PROTECT,
        related_name="daily_challenge",
    )

    def __str__(self):
        return f"Daily challenge: {self.date}"


class Race(models.Model):
    """A race links a passage and a host to a saved race status."""

    class Status(models.TextChoices):
        WAITING = "waiting", "Waiting"
        RUNNING = "running", "Running"
        FINISHED = "finished", "Finished"

    name = models.CharField(max_length=80, blank=True, default="")
    is_deleted = models.BooleanField(default=False)
    paragraph = models.ForeignKey(
        Paragraph,
        on_delete=models.PROTECT,
        related_name="races",
    )
    host = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="hosted_races",
    )
    status = models.CharField(
        max_length=10,
        choices=Status.choices,
        default=Status.WAITING,
    )
    started_at = models.DateTimeField(null=True, blank=True)
    race_text = models.TextField(max_length=2000, blank=True, default="")
    next_race = models.OneToOneField(
        "self", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="previous_race",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"Race {self.pk} ({self.get_status_display()})"


class RaceParticipant(models.Model):
    """One player's entry in one race."""

    race = models.ForeignKey(
        Race,
        on_delete=models.CASCADE,
        related_name="participants",
    )
    player = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="race_entries",
    )
    joined_at = models.DateTimeField(auto_now_add=True)
    typed_text = models.TextField(max_length=2000, blank=True, default="")
    revision = models.PositiveIntegerField(default=0)
    is_ready = models.BooleanField(default=False)
    typing_started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    elapsed_seconds = models.DecimalField(max_digits=14, decimal_places=6, null=True, blank=True)
    wpm = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    accuracy = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)

    class Meta:
        ordering = ["joined_at", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["race", "player"],
                name="unique_player_per_race",
            )
        ]

    def __str__(self):
        return f"{self.player} in race {self.race_id}"
