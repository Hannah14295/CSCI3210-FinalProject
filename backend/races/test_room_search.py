from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import Paragraph, Race


class RoomSearchTests(APITestCase):
    def setUp(self):
        self.player = get_user_model().objects.create_user(username="RoomHost")
        self.passage = Paragraph.objects.create(title="Search test", text="A passage for room search tests.")
        self.client.force_authenticate(self.player)

    def room(self, **fields):
        return Race.objects.create(host=self.player, paragraph=self.passage, **fields)

    def search(self, query, **params):
        return self.client.get(reverse("race-list"), {"search": query, **params})

    def test_name_case_whitespace_and_deleted_rooms(self):
        room = self.room(name="Evening Racers")
        self.room(name="Evening deleted", is_deleted=True)
        self.room(name="Morning")
        rows = self.search("  EVENING  ").json()["results"]
        self.assertEqual([row["id"] for row in rows], [room.pk])

    def test_exact_id_with_optional_hash_and_no_match(self):
        room = self.room(name="A room")
        for query in [str(room.pk), f"#{room.pk}"]:
            self.assertEqual(self.search(query).json()["results"][0]["id"], room.pk)
        for query in ["no matching room", "9" * 100, "#"]:
            self.assertEqual(self.search(query).json()["count"], 0)

    def test_default_room_name_uses_host(self):
        default = self.room()
        self.room(name="Custom room")
        rows = self.search("roomhost").json()["results"]
        self.assertEqual([row["id"] for row in rows], [default.pk])

    def test_searches_older_rooms_and_paginates(self):
        rooms = [self.room(name=f"Club {i}") for i in range(12)]
        for _ in range(11):
            self.room(name="Other")
        first = self.search("club").json()
        second = self.search("club", page=2).json()
        self.assertEqual(first["count"], 12)
        self.assertEqual(len(first["results"]), 10)
        self.assertEqual([row["id"] for row in second["results"]], [rooms[1].pk, rooms[0].pk])
        self.assertEqual(self.search("").json()["count"], 23)

    def test_requires_sign_in(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.search("club").status_code, 401)
