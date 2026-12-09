from rest_framework.routers import DefaultRouter
from django.urls import path

from .views import DailyChallengeView, ParagraphViewSet, RaceViewSet, LeaderboardViewSet

router = DefaultRouter()
router.register("paragraphs", ParagraphViewSet, basename="paragraph")
router.register("races", RaceViewSet, basename="race")
router.register("leaderboard", LeaderboardViewSet, basename="leaderboard")
urlpatterns = [
    path(
        "daily-challenge/",
        DailyChallengeView.as_view(),
        name="daily-challenge",
    ),
] + router.urls
