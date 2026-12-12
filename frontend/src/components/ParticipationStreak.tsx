import { useEffect, useState } from 'react';
import { useAuth } from '../auth';
import { describeError, request } from '../api';
import { participationStreakSchema } from '../types';
import type { ParticipationStreak as Streak } from '../types';

function calendarLabel(date: string, weekdayOnly = false) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, {
    timeZone: 'UTC', weekday: 'short',
    ...(weekdayOnly ? {} : { month: 'short', day: 'numeric' }),
  });
}

export function ParticipationStreak() {
  const { token } = useAuth();
  const [streak, setStreak] = useState<Streak | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    request('participation-streak/', participationStreakSchema, token, {
      signal: controller.signal,
    }).then(setStreak).catch(problem => {
      if (!controller.signal.aborted) setError(describeError(problem));
    });
    return () => controller.abort();
  }, [token, refresh]);

  useEffect(() => {
    const reload = () => setRefresh(value => value + 1);
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, []);

  useEffect(() => {
    if (!streak) return;
    const timer = window.setTimeout(
      () => setRefresh(value => value + 1),
      Math.max(1000, Date.parse(streak.resets_at) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [streak]);

  if (error) return (
    <div className="participation-streak streak-error" role="status">
      <p>Couldn’t load your streak. {error}</p>
      <button type="button" className="button subtle" onClick={() => setRefresh(value => value + 1)}>Retry</button>
    </div>
  );
  if (!streak) return <p className="muted" role="status">Loading your streak…</p>;

  const encouragement = streak.participated_today
    ? 'You finished a race today. Come back tomorrow!'
    : streak.current_streak > 0
      ? 'Finish a race today to keep your streak going.'
      : 'Finish a race today to start a streak.';

  return (
    <section className="participation-streak" aria-label="Daily participation streak">
      <div className="streak-details">
        <strong className="streak-count">{streak.current_streak}-day streak</strong>
        <span className="streak-best">Best: {streak.longest_streak} {streak.longest_streak === 1 ? 'day' : 'days'}</span>
        <p>{encouragement}</p>
      </div>
      <ul className="streak-week" aria-label="Participation over the last seven days">
        {streak.days.map(day => (
          <li
            key={day.date}
            className={`streak-day${day.participated ? ' completed' : ''}${day.date === streak.today ? ' today' : ''}`}
            aria-label={`${calendarLabel(day.date)}${day.date === streak.today ? ' (today)' : ''}: ${day.participated ? 'race completed' : 'no completed race'}`}
            title={`${day.date}: ${day.participated ? 'Race completed' : 'No completed race'}`}
          >
            <span aria-hidden="true">{calendarLabel(day.date, true)}</span>
            <span className="streak-day-mark" aria-hidden="true">{day.participated ? '✓' : '·'}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
