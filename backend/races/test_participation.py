from datetime import date, datetime, timedelta, timezone as dt_timezone
from importlib import import_module
from types import SimpleNamespace
from unittest.mock import patch

from django.apps import apps
from django.contrib.auth import get_user_model
from django.db import connection
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import DailyParticipation, Paragraph, Race, RaceParticipant
from .participation import participation_summary, record_participation
from .services import RaceConflict, update_typing


class ParticipationTests(APITestCase):
    def setUp(self):
        self.player = get_user_model().objects.create_user(username="streakplayer")
        self.other = get_user_model().objects.create_user(username="otherstreakplayer")
        self.today = date(2026, 12, 11)
        self.date_patch = patch("races.participation.timezone.localdate", return_value=self.today)
        self.date_patch.start()
        self.addCleanup(self.date_patch.stop)
        self.client.force_authenticate(self.player)

    def add_days(self, offsets, player=None):
        DailyParticipation.objects.bulk_create([
            DailyParticipation(player=player or self.player, date=self.today + timedelta(days=offset))
            for offset in offsets
        ])

    def summary(self):
        return participation_summary(player_id=self.player.pk)

    def test_empty_history_and_api_require_authentication(self):
        summary = self.summary()
        self.assertEqual(summary["current_streak"], 0)
        self.assertEqual(summary["longest_streak"], 0)
        self.assertFalse(summary["participated_today"])
        self.assertIsNone(summary["last_participation_date"])
        self.assertEqual(len(summary["days"]), 7)
        self.assertEqual(summary["days"][-1]["date"], self.today.isoformat())
        self.assertEqual(self.client.get(reverse("participation-streak")).status_code, 200)
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(reverse("participation-streak")).status_code, 401)

    def test_consecutive_days_count_once_per_day(self):
        self.add_days([-2, -1, 0])
        self.assertEqual(self.summary()["current_streak"], 3)
        self.assertEqual(self.summary()["longest_streak"], 3)
        self.assertTrue(self.summary()["participated_today"])
        self.assertTrue(all(day["participated"] for day in self.summary()["days"][-3:]))

    def test_yesterdays_streak_stays_active_until_today_is_missed(self):
        self.add_days([-3, -2, -1])
        self.assertEqual(self.summary()["current_streak"], 3)
        self.assertFalse(self.summary()["participated_today"])
        with patch("races.participation.timezone.localdate", return_value=self.today + timedelta(days=1)):
            self.assertEqual(self.summary()["current_streak"], 0)
            self.assertEqual(self.summary()["longest_streak"], 3)

    def test_gap_starts_new_streak_without_losing_personal_best(self):
        self.add_days([-8, -7, -6, -5, -1, 0])
        self.assertEqual(self.summary()["current_streak"], 2)
        self.assertEqual(self.summary()["longest_streak"], 4)

    def test_streaks_are_isolated_between_players_and_cannot_be_spoofed(self):
        self.add_days([-2, -1, 0], player=self.other)
        response = self.client.get(reverse("participation-streak"), {"player": self.other.pk})
        self.assertEqual(response.data["current_streak"], 0)

    def test_recording_is_idempotent_and_room_deletion_does_not_remove_activity(self):
        now = timezone.now()
        record_participation(player_id=self.player.pk, finished_at=now)
        record_participation(player_id=self.player.pk, finished_at=now)
        self.assertEqual(DailyParticipation.objects.filter(player=self.player).count(), 1)
        race = Race.objects.create(host=self.player, paragraph=Paragraph.objects.first())
        self.client.delete(reverse("race-detail", args=[race.pk]))
        self.assertEqual(DailyParticipation.objects.filter(player=self.player).count(), 1)


class ParticipationRecordingTests(APITestCase):
    def setUp(self):
        self.player = get_user_model().objects.create_user(username="recordplayer")
        self.now = datetime(2026, 12, 11, 23, 59, tzinfo=dt_timezone.utc)
        self.paragraph = Paragraph.objects.create(title="Streak practice", text="Practice a little every day to build your typing speed.")

    def make_race(self):
        race = Race.objects.create(
            host=self.player, paragraph=self.paragraph, status=Race.Status.RUNNING,
            race_text=self.paragraph.text, started_at=self.now - timedelta(seconds=30),
        )
        RaceParticipant.objects.create(race=race, player=self.player)
        return race

    def test_only_finishing_a_race_records_participation(self):
        race = self.make_race()
        with patch("races.services.timezone.now", return_value=self.now):
            update_typing(race_id=race.pk, player_id=self.player.pk, text="P")
            self.assertFalse(DailyParticipation.objects.exists())
            update_typing(race_id=race.pk, player_id=self.player.pk, text=self.paragraph.text)
            self.assertEqual(DailyParticipation.objects.get().date, self.now.date())
            with self.assertRaises(RaceConflict):
                update_typing(race_id=race.pk, player_id=self.player.pk, text=self.paragraph.text)
        self.assertEqual(DailyParticipation.objects.count(), 1)

    def test_races_across_midnight_record_different_calendar_days(self):
        for moment in [self.now, self.now + timedelta(minutes=2)]:
            race = self.make_race()
            with patch("races.services.timezone.now", return_value=moment):
                update_typing(race_id=race.pk, player_id=self.player.pk, text=self.paragraph.text)
        self.assertEqual(list(DailyParticipation.objects.values_list("date", flat=True)), [date(2026, 12, 11), date(2026, 12, 12)])

    def test_existing_completed_races_are_backfilled_without_duplicates(self):
        for _ in range(2):
            race = self.make_race()
            RaceParticipant.objects.filter(race=race).update(finished_at=self.now)
        migration = import_module("races.migrations.0020_dailyparticipation")
        for _ in range(2):
            migration.backfill_participation(apps, SimpleNamespace(connection=connection))
        self.assertEqual(DailyParticipation.objects.count(), 1)
        self.assertEqual(DailyParticipation.objects.get().date, self.now.date())
