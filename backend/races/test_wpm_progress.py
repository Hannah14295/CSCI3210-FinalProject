from datetime import timedelta
import csv
import io

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import Paragraph, Race, RaceParticipant


class WpmProgressTests(APITestCase):
    def setUp(self):
        self.player = get_user_model().objects.create_user(username="chartplayer")
        self.other = get_user_model().objects.create_user(username="otherchartplayer")
        passage = Paragraph.objects.create(title="Chart passage", text="A passage for testing typing progress.")
        self.race = Race.objects.create(host=self.player, paragraph=passage, is_deleted=True)
        self.client.force_authenticate(self.player)

    def run_for(self, player, **overrides):
        race = Race.objects.create(host=player, paragraph=self.race.paragraph)
        values = dict(race=race, player=player, finished_at=timezone.now(), wpm="42.50", elapsed_seconds=30)
        values.update(overrides)
        return RaceParticipant.objects.create(**values)

    def test_authentication_and_empty_history(self):
        url = reverse("wpm-progress")
        self.assertEqual(self.client.get(url).json(), {"results": []})
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(url).status_code, 401)

    def test_only_own_completed_scores_and_preserves_deleted_room_results(self):
        saved = self.run_for(self.player, race=self.race, wpm="0.00")
        self.run_for(self.other)
        self.run_for(self.player, finished_at=None)
        self.run_for(self.player, wpm=None)
        self.run_for(self.player, elapsed_seconds=0)
        response = self.client.get(reverse("wpm-progress"), {"player": self.other.pk})
        self.assertEqual(response.status_code, 200)
        rows = response.json()["results"]
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["id"], saved.pk)
        self.assertEqual(rows[0]["wpm"], 0)
        self.assertEqual(rows[0]["race_id"], self.race.pk)

    def test_latest_50_are_returned_in_chronological_order(self):
        now = timezone.now()
        runs = [self.run_for(self.player, finished_at=now + timedelta(minutes=i)) for i in range(52)]
        rows = self.client.get(reverse("wpm-progress")).json()["results"]
        self.assertEqual([row["id"] for row in rows], [run.pk for run in runs[-50:]])

    def test_equal_finish_times_have_stable_order(self):
        now = timezone.now()
        first = self.run_for(self.player, finished_at=now)
        second = self.run_for(self.player, finished_at=now)
        rows = self.client.get(reverse("wpm-progress")).json()["results"]
        self.assertEqual([row["id"] for row in rows], [first.pk, second.pk])

    def csv_rows(self, response):
        return list(csv.reader(io.StringIO(response.content.decode("utf-8-sig"))))

    def test_csv_requires_authentication_and_empty_history_has_headers(self):
        response = self.client.get(reverse("race-history-csv"), HTTP_ACCEPT="*/*")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "text/csv; charset=utf-8")
        self.assertIn('filename="race-history.csv"', response["Content-Disposition"])
        self.assertEqual(len(self.csv_rows(response)), 1)
        self.client.force_authenticate(None)
        response = self.client.get(reverse("race-history-csv"), HTTP_ACCEPT="*/*")
        self.assertEqual(response.status_code, 401)
        self.assertIn("detail", response.json())

    def test_csv_exports_only_own_completed_scores_with_deleted_rooms(self):
        saved = self.run_for(self.player, race=self.race, accuracy="98.25")
        self.run_for(self.other)
        self.run_for(self.player, finished_at=None)
        self.run_for(self.player, wpm=None)
        self.run_for(self.player, elapsed_seconds=0)
        response = self.client.get(reverse("race-history-csv"), {"player": self.other.pk})
        rows = self.csv_rows(response)
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[1], [str(saved.pk), str(self.race.pk), saved.finished_at.isoformat(), "42.50", "98.25", "30.000000"])

    def test_csv_contains_full_history_chronologically_and_blank_missing_accuracy(self):
        now = timezone.now()
        runs = [self.run_for(self.player, finished_at=now + timedelta(minutes=i)) for i in range(52)]
        rows = self.csv_rows(self.client.get(reverse("race-history-csv")))
        self.assertEqual(len(rows), 53)
        self.assertEqual([int(row[0]) for row in rows[1:]], [run.pk for run in runs])
        self.assertEqual(rows[1][4], "")
