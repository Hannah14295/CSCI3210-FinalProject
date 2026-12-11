from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import Paragraph


class PassageSearchTests(APITestCase):
    def setUp(self):
        Paragraph.objects.all().delete()
        self.user = get_user_model().objects.create_user(username="searchplayer")
        other = get_user_model().objects.create_user(username="searchother")
        self.public = Paragraph.objects.create(title="Forest trail", text="A quiet woodland trail winds over the hills.")
        self.custom = Paragraph.objects.create(title="My training", text="Practice typing a FOREST passage every day.", created_by=self.user)
        Paragraph.objects.create(title="Forest secret", text=self.public.text, created_by=other)
        Paragraph.objects.create(title="Forest removed", text=self.public.text, is_deleted=True)
        self.url = reverse("paragraph-list")

    def test_anonymous_search_only_returns_active_public_matches(self):
        response = self.client.get(self.url, {"search": "  FOREST  "})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["id"], self.public.pk)

    def test_authenticated_search_matches_titles_and_text_without_exposing_other_owners(self):
        self.client.force_authenticate(self.user)
        response = self.client.get(self.url, {"search": "forest"})
        self.assertEqual(response.data["count"], 2)
        self.assertEqual({row["id"] for row in response.data["results"]}, {self.public.pk, self.custom.pk})

    def test_personal_library_search_excludes_builtins(self):
        self.client.force_authenticate(self.user)
        response = self.client.get(self.url, {"search": "forest", "mine": "true"})
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["id"], self.custom.pk)

    def test_search_applies_before_pagination(self):
        Paragraph.objects.bulk_create([
            Paragraph(title=f"Practice {number}", text=self.public.text) for number in range(25)
        ])
        last = Paragraph.objects.create(title="Last needle", text=self.public.text)
        response = self.client.get(self.url, {"search": "needle"})
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["id"], last.pk)

    def test_empty_query_restores_visible_passages_and_no_matches_returns_an_empty_list(self):
        self.client.force_authenticate(self.user)
        self.assertEqual(self.client.get(self.url, {"search": "   "}).data["count"], 2)
        response = self.client.get(self.url, {"search": "unmatched phrase"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 0)
        self.assertEqual(response.data["results"], [])
