import csv
from datetime import timezone as datetime_timezone

from django.http import HttpResponse
from rest_framework import mixins, serializers, status
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.viewsets import GenericViewSet, ModelViewSet
from rest_framework.exceptions import PermissionDenied
from rest_framework.views import APIView
from django.db import transaction
from django.db.models import Exists, F, Max, OuterRef, Q, Window
from django.db.models.functions import RowNumber

from .models import Paragraph, PassageFavorite, Race, RaceParticipant
from .serializers import (
    ParagraphSerializer, RaceSerializer, RaceParticipantSerializer,
    LeaderboardSerializer, PersonalBestSerializer, RenameRaceSerializer,
)
from . import services
from .participation import participation_summary


class ParagraphViewSet(ModelViewSet):
    """Players can use built-in passages and manage their own custom passages."""

    queryset = Paragraph.objects.filter(is_deleted=False).select_related("created_by")
    serializer_class = ParagraphSerializer

    def get_permissions(self):
        permission = AllowAny if self.action in ("list", "retrieve") else IsAuthenticated
        return [permission()]

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if self.request.query_params.get("mine") == "true":
            queryset = queryset.filter(created_by=user) if user.is_authenticated else queryset.none()
        elif user.is_authenticated:
            queryset = queryset.filter(Q(created_by__isnull=True) | Q(created_by=user))
        else:
            queryset = queryset.filter(created_by__isnull=True)
        if user.is_authenticated:
            queryset = queryset.annotate(is_favorite=Exists(
                PassageFavorite.objects.filter(player=user, paragraph_id=OuterRef("pk"))
            ))
        if self.action == "list":
            if self.request.query_params.get("favorites") == "true":
                queryset = queryset.filter(is_favorite=True) if user.is_authenticated else queryset.none()
            search = self.request.query_params.get("search", "").strip()
            if search:
                queryset = queryset.filter(Q(title__icontains=search) | Q(text__icontains=search))
        if self.action in ("update", "partial_update", "destroy", "favorite"):
            queryset = queryset.select_related(None).select_for_update()
        return queryset

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @action(detail=True, methods=["post", "delete"], serializer_class=serializers.Serializer)
    @transaction.atomic
    def favorite(self, request, pk=None):
        passage = self.get_object()
        if request.method == "POST":
            PassageFavorite.objects.get_or_create(player=request.user, paragraph=passage)
            passage.is_favorite = True
        else:
            PassageFavorite.objects.filter(player=request.user, paragraph=passage).delete()
            passage.is_favorite = False
        return Response(ParagraphSerializer(passage, context=self.get_serializer_context()).data)

    def perform_update(self, serializer):
        if serializer.instance.created_by_id != self.request.user.pk:
            raise PermissionDenied("Only the creator can edit this passage.")
        serializer.save()

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        return super().update(request, *args, **kwargs)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        passage = self.get_object()
        if passage.created_by_id != request.user.pk:
            raise PermissionDenied("Only the creator can delete this passage.")
        passage.is_deleted = True
        passage.save(update_fields=["is_deleted"])
        return Response({"detail": "Passage deleted. Existing races and scores are preserved."})


class RoomPagination(PageNumberPagination):
    page_size = 10


class RaceViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    GenericViewSet,
):
    serializer_class = RaceSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = RoomPagination
    queryset = (
        Race.objects.filter(is_deleted=False)
        .select_related("host", "paragraph")
        .prefetch_related("participants__player")
    )

    def get_queryset(self):
        queryset = super().get_queryset()

        if self.action == "list":
            search = self.request.query_params.get("search", "").strip()

            if search:
                matches = (
                    Q(name__icontains=search)
                    | Q(name="", host__username__icontains=search)
                )
                room_id = search.removeprefix("#")

                if (
                    room_id.isascii()
                    and room_id.isdecimal()
                    and len(room_id) <= 18
                ):
                    matches = matches | Q(pk=int(room_id))

                queryset = queryset.filter(matches)

        return queryset


    def get_serializer_class(self):
        if self.action == "rename":
            return RenameRaceSerializer

        if self.action in ("join", "start", "rematch"):
            return serializers.Serializer  # These actions take no body fields.
        return super().get_serializer_class()

    def perform_create(self, serializer):
        # Identity comes from authentication, never from a submitted host ID.
        serializer.instance = services.create_race(
            host=self.request.user, paragraph=serializer.validated_data["paragraph"]
        )

    @action(detail=True, methods=["post"])
    def join(self, request, pk=None):
        participant, created = services.join_race(race_id=pk, player=request.user)
        return Response(
            RaceParticipantSerializer(participant).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"])
    def start(self, request, pk=None):
        race = services.start_race(race_id=pk, player=request.user)
        return Response(RaceSerializer(race).data)

    @action(detail=True, methods=["post"])
    def ready(self, request, pk=None):
        ready = request.data.get("ready")
        if type(ready) is not bool:
            raise serializers.ValidationError({"ready": "Send true or false."})
        race = services.set_ready(race_id=pk, player=request.user, ready=ready)
        return Response(RaceSerializer(race).data)

    @action(detail=True, methods=["post"])
    def rematch(self, request, pk=None):
        race, created = services.create_rematch(race_id=pk, player=request.user)
        return Response(RaceSerializer(race).data,
                        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def rename(self, request, pk=None):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        race = services.rename_race(
            race_id=pk,
            player=request.user,
            name=serializer.validated_data["name"],
        )
        return Response(RaceSerializer(race).data)

    def destroy(self, request, pk=None):
        services.delete_race(race_id=pk, player=request.user)
        return Response({"detail": "Room deleted."})


class LeaderboardPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "limit"
    max_page_size = 20


class LeaderboardViewSet(mixins.ListModelMixin, GenericViewSet):
    """Rank completed runs by server-saved WPM or accuracy."""

    permission_classes = [AllowAny]
    serializer_class = LeaderboardSerializer
    pagination_class = LeaderboardPagination
    queryset = RaceParticipant.objects.filter(
        finished_at__isnull=False, wpm__isnull=False, elapsed_seconds__gt=0,
    ).select_related("player")

    @action(detail=False, methods=["get"], url_path="personal-bests")
    def personal_bests(self, request):
        # Each maximum is independent: the best speed and precision may come
        # from different attempts. Aggregate the full history, not the top ten.
        players = self.queryset.values("player_id", "player__username").annotate(
            best_wpm=Max("wpm"), best_accuracy=Max("accuracy"),
        ).order_by("-best_wpm", "player__username", "player_id")
        return Response({"results": PersonalBestSerializer(players, many=True).data})

    def get_queryset(self):
        metric = self.request.query_params.get("metric", "wpm")
        if metric not in ("wpm", "accuracy"):
            raise serializers.ValidationError({"metric": "Choose wpm or accuracy."})
        queryset = super().get_queryset()
        fields = ["-wpm", "finished_at", "id"]
        ordering = [F("wpm").desc(), F("finished_at").asc(), F("id").asc()]
        if metric == "accuracy":
            queryset = queryset.filter(accuracy__isnull=False)
            fields.insert(0, "-accuracy")
            ordering.insert(0, F("accuracy").desc())
        return queryset.annotate(
            rank=Window(expression=RowNumber(), order_by=ordering),
        ).order_by(*fields)


class RaceHistoryCsvView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        response = HttpResponse(
            content_type="text/csv; charset=utf-8"
        )
        response["Content-Disposition"] = (
            'attachment; filename="race-history.csv"'
        )
        response["Cache-Control"] = "private, no-store"
        response.write("\ufeff")

        writer = csv.writer(response)
        writer.writerow([
            "Result ID",
            "Race ID",
            "Finished at (UTC)",
            "WPM",
            "Accuracy (%)",
            "Elapsed seconds",
        ])

        runs = RaceParticipant.objects.filter(
            player=request.user,
            finished_at__isnull=False,
            wpm__isnull=False,
            elapsed_seconds__gt=0,
        ).order_by("finished_at", "id")

        for run in runs.iterator():
            writer.writerow([
                run.pk,
                run.race_id,
                run.finished_at.astimezone(
                    datetime_timezone.utc
                ).isoformat(),
                run.wpm,
                run.accuracy if run.accuracy is not None else "",
                run.elapsed_seconds,
            ])

        return response


class WpmProgressView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        runs = RaceParticipant.objects.filter(
            player=request.user,
            finished_at__isnull=False,
            wpm__isnull=False,
            elapsed_seconds__gt=0,
        ).order_by("-finished_at", "-id")[:50]

        return Response({
            "results": [
                {
                    "id": run.pk,
                    "race_id": run.race_id,
                    "finished_at": run.finished_at.isoformat(),
                    "wpm": float(run.wpm),
                }
                for run in reversed(list(runs))
            ]
        })


class ParticipationStreakView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(participation_summary(player_id=request.user.pk))


class DailyChallengeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        challenge = services.get_daily_challenge()

        return Response({
            "date": challenge.date.isoformat(),
            "paragraph": ParagraphSerializer(challenge.paragraph).data,
        })
