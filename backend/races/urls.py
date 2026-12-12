from rest_framework.routers import DefaultRouter
from django.urls import path

from .views import DailyChallengeView, ParagraphViewSet, RaceViewSet, LeaderboardViewSet, ParticipationStreakView, WpmProgressView, RaceHistoryCsvView

router = DefaultRouter()
router.register("paragraphs", ParagraphViewSet, basename="paragraph")
router.register("races", RaceViewSet, basename="race")
router.register("leaderboard", LeaderboardViewSet, basename="leaderboard")
urlpatterns = [
    path("race-history/csv/", RaceHistoryCsvView.as_view(), name="race-history-csv"),
    path("wpm-progress/", WpmProgressView.as_view(), name="wpm-progress"),
    path("participation-streak/", ParticipationStreakView.as_view(), name="participation-streak"),
    path(
        "daily-challenge/",
        DailyChallengeView.as_view(),
        name="daily-challenge",
    ),
] + router.urls
