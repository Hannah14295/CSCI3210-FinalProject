from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APIClient, APITestCase

from .models import Paragraph, PassageFavorite


class PassageFavoriteTests(APITestCase):
    def setUp(self):
        self.player = get_user_model().objects.create_user(username="favoriteplayer")
        self.other = get_user_model().objects.create_user(username="otherfavoriteplayer")
        self.builtin = Paragraph.objects.first()
        self.custom = Paragraph.objects.create(
            title="Personal favorite", text="A custom passage to practice every single day.",
            created_by=self.player,
        )
        self.foreign = Paragraph.objects.create(
            title="Private passage", text=self.custom.text, created_by=self.other,
        )
        self.url = reverse("paragraph-favorite", args=[self.builtin.pk])
        self.client.force_authenticate(self.player)

    def test_add_and_remove_are_idempotent_and_do_not_change_the_passage(self):
        for _ in range(2):
            response = self.client.post(self.url, {"player": self.other.pk})
            self.assertEqual(response.status_code, 200)
            self.assertTrue(response.data["is_favorite"])
            self.assertEqual(response.data["text"], self.builtin.text)
        self.assertEqual(PassageFavorite.objects.filter(player=self.player).count(), 1)
        self.assertFalse(PassageFavorite.objects.filter(player=self.other).exists())
        for _ in range(2):
            response = self.client.delete(self.url)
            self.assertEqual(response.status_code, 200)
            self.assertFalse(response.data["is_favorite"])
        self.assertTrue(Paragraph.objects.filter(pk=self.builtin.pk).exists())
        self.assertFalse(PassageFavorite.objects.exists())

    def test_favorites_persist_for_a_new_client_and_are_private_to_each_player(self):
        self.client.post(self.url)
        new_client = APIClient()
        new_client.force_authenticate(self.player)
        detail = new_client.get(reverse("paragraph-detail", args=[self.builtin.pk]))
        self.assertTrue(detail.data["is_favorite"])
        self.client.force_authenticate(self.other)
        detail = self.client.get(reverse("paragraph-detail", args=[self.builtin.pk]))
        self.assertFalse(detail.data["is_favorite"])
        self.client.delete(self.url)
        self.assertTrue(PassageFavorite.objects.filter(player=self.player, paragraph=self.builtin).exists())

    def test_authentication_is_required(self):
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.post(self.url).status_code, 401)
        self.assertEqual(self.client.delete(self.url).status_code, 401)
        self.assertEqual(self.client.get(reverse("paragraph-list"), {"favorites": "true"}).data["count"], 0)

    def test_private_deleted_and_missing_passages_cannot_be_favorited(self):
        self.custom.is_deleted = True
        self.custom.save(update_fields=["is_deleted"])
        for passage_id in (self.custom.pk, self.foreign.pk, 999999):
            with self.subTest(passage_id=passage_id):
                url = reverse("paragraph-favorite", args=[passage_id])
                self.assertEqual(self.client.post(url).status_code, 404)
                self.assertEqual(self.client.delete(url).status_code, 404)
        self.assertFalse(PassageFavorite.objects.exists())

    def test_favorites_filter_combines_with_personal_library_and_search(self):
        PassageFavorite.objects.create(player=self.player, paragraph=self.builtin)
        PassageFavorite.objects.create(player=self.player, paragraph=self.custom)
        PassageFavorite.objects.create(player=self.other, paragraph=self.foreign)
        url = reverse("paragraph-list")
        response = self.client.get(url, {"favorites": "true"})
        self.assertEqual(response.data["count"], 2)
        self.assertTrue(all(row["is_favorite"] for row in response.data["results"]))
        response = self.client.get(url, {"favorites": "true", "mine": "true", "search": "PERSONAL"})
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["id"], self.custom.pk)

    def test_deleted_favorites_disappear_without_affecting_other_favorites(self):
        PassageFavorite.objects.create(player=self.player, paragraph=self.custom)
        PassageFavorite.objects.create(player=self.player, paragraph=self.builtin)
        self.assertEqual(self.client.delete(reverse("paragraph-detail", args=[self.custom.pk])).status_code, 200)
        response = self.client.get(reverse("paragraph-list"), {"favorites": "true"})
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["id"], self.builtin.pk)

    def test_editing_a_favorite_keeps_its_favorite_status(self):
        PassageFavorite.objects.create(player=self.player, paragraph=self.custom)
        response = self.client.patch(reverse("paragraph-detail", args=[self.custom.pk]), {"title": "Changed title"})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["is_favorite"])
