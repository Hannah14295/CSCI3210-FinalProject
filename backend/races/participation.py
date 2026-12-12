from datetime import datetime, time, timedelta

from django.utils import timezone

from .models import DailyParticipation


def record_participation(*, player_id, finished_at):
    DailyParticipation.objects.get_or_create(
        player_id=player_id, date=timezone.localdate(finished_at),
    )


def participation_summary(*, player_id):
    today = timezone.localdate()
    dates = list(
        DailyParticipation.objects.filter(player_id=player_id, date__lte=today)
        .order_by("date").values_list("date", flat=True)
    )
    active_days = set(dates)
    current_run = longest = 0
    previous = None
    for day in dates:
        current_run = current_run + 1 if previous == day - timedelta(days=1) else 1
        longest = max(longest, current_run)
        previous = day

    last_day = dates[-1] if dates else None
    # Yesterday's streak stays active until the player has had all of today to play.
    current = current_run if last_day in (today, today - timedelta(days=1)) else 0
    return {
        "today": today.isoformat(),
        "timezone": str(timezone.get_current_timezone()),
        "resets_at": datetime.combine(
            today + timedelta(days=1), time.min, tzinfo=timezone.get_current_timezone(),
        ).isoformat(),
        "current_streak": current,
        "longest_streak": longest,
        "participated_today": today in active_days,
        "last_participation_date": last_day.isoformat() if last_day else None,
        "days": [
            {"date": day.isoformat(), "participated": day in active_days}
            for day in (today - timedelta(days=offset) for offset in range(6, -1, -1))
        ],
    }
