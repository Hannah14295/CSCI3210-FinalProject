from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import Paragraph, Race, RaceParticipant


class DeleteRaceTests(APITestCase):
    def setUp(self):
        self.host = get_user_model().objects.create_user(username="deletehost")
        self.guest = get_user_model().objects.create_user(username="deleteguest")
        self.race = Race.objects.create(host=self.host, paragraph=Paragraph.objects.first())
        self.result = RaceParticipant.objects.create(race=self.race, player=self.host)
        self.url = reverse("race-detail", args=[self.race.pk])

    def test_delete_requires_authentication_and_host_ownership(self):
        self.assertEqual(self.client.delete(self.url).status_code, 401)
        self.client.force_authenticate(self.guest)
        self.assertEqual(self.client.delete(self.url).status_code, 403)
        self.race.refresh_from_db()
        self.assertFalse(self.race.is_deleted)

    def test_host_deletes_room_and_repeat_delete_returns_not_found(self):
        self.client.force_authenticate(self.host)
        with self.captureOnCommitCallbacks(execute=True) as callbacks:
            response = self.client.delete(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["detail"], "Room deleted.")
        self.assertEqual(len(callbacks), 1)
        self.race.refresh_from_db()
        self.assertTrue(self.race.is_deleted)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.client.delete(self.url).status_code, 404)
        rooms = self.client.get(reverse("race-list"))
        self.assertNotIn(self.race.pk, [room["id"] for room in rooms.data["results"]])

    def test_deleted_room_blocks_all_race_actions(self):
        self.race.is_deleted = True
        self.race.save(update_fields=["is_deleted"])
        self.client.force_authenticate(self.host)
        for action, body in [
            ("join", {}), ("start", {}), ("ready", {"ready": True}),
            ("rematch", {}), ("rename", {"name": "Another name"}),
        ]:
            with self.subTest(action=action):
                response = self.client.post(
                    reverse(f"race-{action}", args=[self.race.pk]), body, format="json",
                )
                self.assertEqual(response.status_code, 404)

    def test_saved_scores_and_personal_bests_are_preserved(self):
        self.race.status = Race.Status.FINISHED
        self.race.save(update_fields=["status"])
        self.result.finished_at = timezone.now()
        self.result.elapsed_seconds = Decimal("20")
        self.result.wpm = Decimal("55")
        self.result.accuracy = Decimal("98")
        self.result.save()
        self.client.force_authenticate(self.host)
        self.assertEqual(self.client.delete(self.url).status_code, 200)
        self.assertTrue(RaceParticipant.objects.filter(pk=self.result.pk).exists())
        leaderboard = self.client.get(reverse("leaderboard-list"))
        self.assertIn(self.result.pk, [row["id"] for row in leaderboard.data["results"]])
        bests = self.client.get(reverse("leaderboard-personal-bests"))
        self.assertEqual(bests.data["results"][0]["player"]["id"], self.host.pk)

    def test_deleted_rematch_does_not_block_creating_another(self):
        self.race.status = Race.Status.FINISHED
        self.race.save(update_fields=["status"])
        deleted_next = Race.objects.create(
            host=self.host, paragraph=self.race.paragraph, is_deleted=True,
        )
        self.race.next_race = deleted_next
        self.race.save(update_fields=["next_race"])
        self.client.force_authenticate(self.host)
        response = self.client.post(reverse("race-rematch", args=[self.race.pk]))
        self.assertEqual(response.status_code, 201)
        self.assertNotEqual(response.data["id"], deleted_next.pk)
