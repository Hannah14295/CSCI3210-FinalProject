from datetime import date, timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from .models import DailyChallenge, Paragraph, Race


class DailyChallengeTests(APITestCase):
    def setUp(self):
        Paragraph.objects.all().delete()
        self.passage = Paragraph.objects.create(
            title="Today's passage", text="Steady practice builds typing speed and accuracy.",
        )
        self.user = get_user_model().objects.create_user(username="dailyplayer")
        token = Token.objects.create(user=self.user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
        self.url = reverse("daily-challenge")
        self.today = date(2026, 12, 9)
        date_patch = patch("races.services.timezone.localdate", return_value=self.today)
        self.clock = date_patch.start()
        self.addCleanup(date_patch.stop)

    def test_authentication_is_required(self):
        self.client.credentials()
        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.assertFalse(DailyChallenge.objects.exists())

    def test_same_passage_is_shared_for_the_day_even_after_library_changes(self):
        first = self.client.get(self.url)
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.data["date"], self.today.isoformat())
        self.assertEqual(first.data["paragraph"]["id"], self.passage.pk)
        self.assertEqual(first.data["paragraph"]["text"], self.passage.text)
        Paragraph.objects.create(title="New passage", text="New passages enter the daily selection pool.")
        other = get_user_model().objects.create_user(username="otherdailyplayer")
        self.client.force_authenticate(user=other)
        second = self.client.get(self.url)
        self.assertEqual(first.data, second.data)
        self.assertEqual(DailyChallenge.objects.count(), 1)

    def test_new_day_creates_another_challenge(self):
        self.client.get(self.url)
        tomorrow = self.today + timedelta(days=1)
        self.clock.return_value = tomorrow
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["date"], tomorrow.isoformat())
        self.assertEqual(DailyChallenge.objects.count(), 2)

    def test_new_passages_are_eligible_without_hardcoded_ids(self):
        self.passage.delete()
        newest = Paragraph.objects.create(
            title="Added later", text="A newly added passage can become the daily challenge.",
        )
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["paragraph"]["id"], newest.pk)

    def test_empty_library_returns_a_clear_error_without_saving_a_challenge(self):
        self.passage.delete()
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 404)
        self.assertIn("No passages", str(response.data["detail"]))
        self.assertFalse(DailyChallenge.objects.exists())

    def test_daily_passage_can_create_a_normal_race(self):
        challenge = self.client.get(self.url)
        response = self.client.post(reverse("race-list"), {
            "paragraph": challenge.data["paragraph"]["id"],
        })
        self.assertEqual(response.status_code, 201)
        race = Race.objects.get(pk=response.data["id"])
        self.assertEqual(race.paragraph_id, self.passage.pk)
        self.assertEqual(race.host_id, self.user.pk)
        self.assertEqual(race.participants.get().player_id, self.user.pk)
