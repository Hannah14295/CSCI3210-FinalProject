import { z } from 'zod';

export const userSchema = z.object({ id: z.number(), username: z.string() });
const decimalSchema = z.union([z.string(), z.number()]).transform(Number);
export const metricsSchema = z.object({
  typed_characters: z.number(), correct_characters: z.number(), correct_prefix: z.number(),
  progress: z.number(), accuracy: z.number(), complete: z.boolean(), wpm: z.number(),
});
export const participantSchema = z.object({
  id: z.number(), player: userSchema, joined_at: z.string(), revision: z.number(), is_ready: z.boolean(), typing_started_at: z.string().nullable(),
  metrics: metricsSchema, finished_at: z.string().nullable(),
  elapsed_seconds: decimalSchema.nullable(), wpm: decimalSchema.nullable(), accuracy: decimalSchema.nullable(),
});
export const raceSchema = z.object({
  name: z.string(),
  id: z.number(), paragraph: z.number(), paragraph_text: z.string(), host: userSchema,
  status: z.enum(['waiting', 'running', 'finished']), created_at: z.string(),
  started_at: z.string().nullable(), server_time: z.string(), next_race_id: z.number().nullable(), participants: z.array(participantSchema),
});
export const paragraphSchema = z.object({
  id: z.number(), title: z.string(), text: z.string(), created_by: userSchema.nullable(),
  is_favorite: z.boolean(),
});
export const dailyChallengeSchema = z.object({
  date: z.string(),
  paragraph: paragraphSchema,
});
export const resultSchema = z.object({
  rank: z.number(), id: z.number(), race: z.number(), player: userSchema,
  wpm: decimalSchema, accuracy: decimalSchema.nullable(), elapsed_seconds: decimalSchema, finished_at: z.string(),
});
export const authSchema = z.object({ user: userSchema, token: z.string() });
export const personalBestsSchema = z.object({
  results: z.array(z.object({
    player: userSchema, best_wpm: decimalSchema, best_accuracy: decimalSchema.nullable(),
  })),
});
export type PersonalBest = z.infer<typeof personalBestsSchema>['results'][number];
export const pageSchema = <T extends z.ZodType>(item: T) => z.object({
  count: z.number(), next: z.string().nullable(), previous: z.string().nullable(), results: z.array(item),
});
export const socketEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('race.deleted'), race_id: z.number(), detail: z.string() }),
  z.object({ type: z.literal('auth.required') }),
  z.object({ type: z.literal('pong'), race: raceSchema }),
  z.object({ type: z.literal('connected'), race_id: z.number(), player: userSchema, race: raceSchema, your_text: z.string() }),
  z.object({ type: z.literal('race.updated'), race: raceSchema }),
  metricsSchema.extend({
    type: z.literal('progress.updated'), race_id: z.number(), player: userSchema, revision: z.number(),
    finished_at: z.string().nullable(), elapsed_seconds: z.number(),
    typing_started_at: z.string().nullable(),
  }),
  z.object({ type: z.literal('error'), detail: z.unknown(), status: z.number().optional() }),
]);
export type User = z.infer<typeof userSchema>;
export type Metrics = z.infer<typeof metricsSchema>;
export type Participant = z.infer<typeof participantSchema>;
export type Race = z.infer<typeof raceSchema>;
export type Paragraph = z.infer<typeof paragraphSchema>;
export type Result = z.infer<typeof resultSchema>;
export const messageSchema = z.object({
  detail: z.string(),
});
export const passwordChangeSchema = messageSchema;

export const wpmProgressSchema = z.object({
  results: z.array(z.object({
    id: z.number(),
    race_id: z.number(),
    finished_at: z.string(),
    wpm: z.number().nonnegative(),
  })),
});
export type WpmResult = z.infer<typeof wpmProgressSchema>['results'][number];

export const participationStreakSchema = z.object({
  today: z.string(),
  timezone: z.string(),
  resets_at: z.string(),
  current_streak: z.number().int().nonnegative(),
  longest_streak: z.number().int().nonnegative(),
  participated_today: z.boolean(),
  last_participation_date: z.string().nullable(),
  days: z.array(z.object({
    date: z.string(),
    participated: z.boolean(),
  })),
});
export type ParticipationStreak = z.infer<typeof participationStreakSchema>;
