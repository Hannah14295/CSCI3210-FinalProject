from rest_framework import serializers
from django.utils import timezone
from django.db.models import Q

from accounts.serializers import UserSerializer

from .models import Paragraph, Race, RaceParticipant
from .typing import typing_metrics, calculate_wpm


class ParagraphSerializer(serializers.ModelSerializer):
    """Passage content is editable; ownership is assigned by the server."""

    created_by = UserSerializer(read_only=True)
    is_favorite = serializers.BooleanField(read_only=True, default=False)

    class Meta:
        model = Paragraph
        fields = ["id", "title", "text", "created_by", "is_favorite"]
        read_only_fields = ["id", "created_by", "is_favorite"]


class RaceParticipantSerializer(serializers.ModelSerializer):
    player = UserSerializer(read_only=True)
    metrics = serializers.SerializerMethodField()

    def get_metrics(self, participant):
        race = participant.race
        metrics = typing_metrics(race.race_text, participant.typed_text)
        end = participant.finished_at or timezone.now()
        elapsed = (end - participant.typing_started_at).total_seconds() if participant.typing_started_at else 0
        metrics["wpm"] = float(
            participant.wpm if participant.wpm is not None
            else calculate_wpm(metrics["correct_characters"], elapsed)
        )
        return metrics

    class Meta:
        model = RaceParticipant
        fields = ["id", "player", "joined_at", "revision", "is_ready", "typing_started_at", "metrics", "finished_at", "elapsed_seconds", "wpm", "accuracy"]
        read_only_fields = fields


class RaceSerializer(serializers.ModelSerializer):
    host = UserSerializer(read_only=True)
    participants = RaceParticipantSerializer(many=True, read_only=True)
    paragraph_text = serializers.SerializerMethodField()
    server_time = serializers.SerializerMethodField()
    next_race_id = serializers.IntegerField(read_only=True, allow_null=True)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        request = self.context.get("request")
        passages = Paragraph.objects.filter(is_deleted=False)
        if request and request.user.is_authenticated:
            passages = passages.filter(Q(created_by__isnull=True) | Q(created_by=request.user))
        else:
            passages = passages.filter(created_by__isnull=True)
        self.fields["paragraph"].queryset = passages

    def get_server_time(self, race):
        return timezone.now().isoformat()

    def get_paragraph_text(self, race):
        return race.race_text or race.paragraph.text

    class Meta:
        model = Race
        fields = ["id", "name", "paragraph", "paragraph_text", "host", "status", "created_at", "started_at", "server_time", "next_race_id", "participants"]
        read_only_fields = ["id", "name", "paragraph_text", "host", "status", "created_at", "started_at", "server_time", "next_race_id", "participants"]


class LeaderboardSerializer(serializers.ModelSerializer):
    rank = serializers.IntegerField(read_only=True)
    player = UserSerializer(read_only=True)

    class Meta:
        model = RaceParticipant
        fields = ["rank", "id", "race", "player", "wpm", "accuracy", "elapsed_seconds", "finished_at"]
        read_only_fields = fields


class PersonalBestSerializer(serializers.Serializer):
    player = serializers.SerializerMethodField()
    best_wpm = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)
    best_accuracy = serializers.DecimalField(max_digits=5, decimal_places=2, allow_null=True, read_only=True)

    def get_player(self, row):
        return {"id": row["player_id"], "username": row["player__username"]}


class RenameRaceSerializer(serializers.Serializer):
    name = serializers.CharField(
        max_length=80,
        allow_blank=False,
        trim_whitespace=True,
    )
