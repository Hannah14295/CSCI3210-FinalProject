from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import Paragraph, Race, RaceParticipant
from .services import get_daily_challenge


class CustomPassageTests(APITestCase):
    def setUp(self):
        self.owner = get_user_model().objects.create_user(username="passageowner")
        self.other = get_user_model().objects.create_user(username="otherowner")
        self.builtin = Paragraph.objects.first()
        self.custom = Paragraph.objects.create(
            title="My practice", text="Steady practice makes every new typing race easier.",
            created_by=self.owner,
        )
        self.url = reverse("paragraph-detail", args=[self.custom.pk])
        self.client.force_authenticate(self.owner)

    def test_create_assigns_owner_and_ignores_spoofed_fields(self):
        response = self.client.post(reverse("paragraph-list"), {
            "title": "New practice", "text": "This custom passage is ready for a typing race.",
            "created_by": self.other.pk, "is_deleted": True,
        }, format="json")
        self.assertEqual(response.status_code, 201)
        passage = Paragraph.objects.get(pk=response.data["id"])
        self.assertEqual(passage.created_by_id, self.owner.pk)
        self.assertFalse(passage.is_deleted)
        self.assertEqual(response.data["created_by"]["id"], self.owner.pk)

    def test_owner_can_edit_and_other_users_cannot_read_or_modify_custom_passages(self):
        response = self.client.patch(self.url, {"title": "Edited practice"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["title"], "Edited practice")
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.client.patch(self.url, {"title": "Stolen"}).status_code, 404)
        self.assertEqual(self.client.delete(self.url).status_code, 404)
        self.custom.refresh_from_db()
        self.assertEqual(self.custom.title, "Edited practice")
        self.assertFalse(self.custom.is_deleted)

    def test_mine_filter_lists_only_own_active_passages(self):
        Paragraph.objects.create(title="Another user's", text=self.custom.text, created_by=self.other)
        Paragraph.objects.create(title="Deleted", text=self.custom.text, created_by=self.owner, is_deleted=True)
        response = self.client.get(reverse("paragraph-list"), {"mine": "true"})
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["id"], self.custom.pk)
        self.client.force_authenticate(user=None)
        public = self.client.get(reverse("paragraph-list"))
        self.assertNotIn(self.custom.pk, [row["id"] for row in public.data["results"]])

    def test_builtins_cannot_be_modified_through_player_endpoints(self):
        url = reverse("paragraph-detail", args=[self.builtin.pk])
        self.assertEqual(self.client.patch(url, {"title": "Changed"}).status_code, 403)
        self.assertEqual(self.client.delete(url).status_code, 403)

    def test_input_validation_rejects_bad_titles_and_text(self):
        for changes in [
            {"title": ""}, {"title": " "}, {"title": "a" * 101},
            {"text": "short"}, {"text": " " * 25}, {"text": "a" * 2001},
        ]:
            with self.subTest(changes=changes):
                response = self.client.post(reverse("paragraph-list"), {
                    "title": "Valid title", "text": self.custom.text, **changes,
                })
                self.assertEqual(response.status_code, 400)

    def test_edits_and_deletion_preserve_existing_race_text_and_results(self):
        response = self.client.post(reverse("race-list"), {"paragraph": self.custom.pk})
        self.assertEqual(response.status_code, 201)
        race = Race.objects.get(pk=response.data["id"])
        original = race.race_text
        self.assertEqual(original, self.custom.text)
        changed = self.client.patch(self.url, {"text": "This is a completely different practice passage."})
        self.assertEqual(changed.status_code, 200)
        self.assertEqual(self.client.delete(self.url).status_code, 200)
        self.custom.refresh_from_db()
        self.assertTrue(self.custom.is_deleted)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        detail = self.client.get(reverse("race-detail", args=[race.pk]))
        self.assertEqual(detail.data["paragraph_text"], original)
        self.assertTrue(RaceParticipant.objects.filter(race=race, player=self.owner).exists())
        self.assertEqual(self.client.post(reverse("race-list"), {"paragraph": self.custom.pk}).status_code, 400)

    def test_other_users_cannot_host_a_race_using_private_passage_ids(self):
        self.client.force_authenticate(self.other)
        response = self.client.post(reverse("race-list"), {"paragraph": self.custom.pk})
        self.assertEqual(response.status_code, 400)
        self.assertFalse(Race.objects.exists())

    def test_daily_challenge_excludes_private_and_deleted_passages(self):
        Paragraph.objects.filter(created_by__isnull=True).exclude(pk=self.builtin.pk).delete()
        Paragraph.objects.create(title="Removed public", text=self.custom.text, is_deleted=True)
        challenge = get_daily_challenge()
        self.assertEqual(challenge.paragraph_id, self.builtin.pk)
