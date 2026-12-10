from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import Paragraph, Race, RaceParticipant


class RenameRaceTests(APITestCase):
    def setUp(self):
        self.host = get_user_model().objects.create_user(username="renamehost")
        self.guest = get_user_model().objects.create_user(username="renameguest")
        self.race = Race.objects.create(host=self.host, paragraph=Paragraph.objects.first())
        RaceParticipant.objects.create(race=self.race, player=self.host)
        RaceParticipant.objects.create(race=self.race, player=self.guest)
        self.url = reverse("race-rename", args=[self.race.pk])

    def test_authentication_and_host_ownership_are_required(self):
        self.assertEqual(self.client.post(self.url, {"name": "New room"}).status_code, 401)
        self.client.force_authenticate(self.guest)
        response = self.client.post(self.url, {"name": "New room", "host": self.guest.pk})
        self.assertEqual(response.status_code, 403)
        self.race.refresh_from_db()
        self.assertEqual(self.race.name, "")

    def test_name_is_saved_trimmed_broadcast_and_returned_in_room_lists(self):
        self.client.force_authenticate(self.host)
        with self.captureOnCommitCallbacks(execute=True) as callbacks:
            response = self.client.post(self.url, {"name": "  Friday racers  "})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["name"], "Friday racers")
        self.assertEqual(len(callbacks), 1)
        self.race.refresh_from_db()
        self.assertEqual(self.race.name, "Friday racers")
        detail = self.client.get(reverse("race-detail", args=[self.race.pk]))
        self.assertEqual(detail.data["name"], "Friday racers")
        rooms = self.client.get(reverse("race-list"))
        self.assertEqual(rooms.data["results"][0]["name"], "Friday racers")

    def test_empty_missing_and_overlong_names_are_rejected(self):
        self.client.force_authenticate(self.host)
        for body in [{}, {"name": ""}, {"name": "   "}, {"name": "a" * 81}]:
            with self.subTest(body=body):
                self.assertEqual(self.client.post(self.url, body).status_code, 400)
        self.race.refresh_from_db()
        self.assertEqual(self.race.name, "")

    def test_maximum_length_is_accepted(self):
        self.client.force_authenticate(self.host)
        response = self.client.post(self.url, {"name": "a" * 80})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["name"], "a" * 80)

    def test_missing_room_returns_not_found(self):
        self.client.force_authenticate(self.host)
        response = self.client.post(
            reverse("race-rename", args=[999999]), {"name": "New room"},
        )
        self.assertEqual(response.status_code, 404)
