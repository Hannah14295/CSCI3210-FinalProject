from rest_framework.routers import DefaultRouter
from django.urls import path

from .views import DailyChallengeView, ParagraphViewSet, RaceViewSet, LeaderboardViewSet, ParticipationStreakView

router = DefaultRouter()
router.register("paragraphs", ParagraphViewSet, basename="paragraph")
router.register("races", RaceViewSet, basename="race")
router.register("leaderboard", LeaderboardViewSet, basename="leaderboard")
urlpatterns = [
    path("participation-streak/", ParticipationStreakView.as_view(), name="participation-streak"),
    path(
        "daily-challenge/",
        DailyChallengeView.as_view(),
        name="daily-challenge",
    ),
] + router.urls
