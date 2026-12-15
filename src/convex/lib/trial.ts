/**
 * Free trial settings, shared by the backend and the app.
 *
 * Every new account can start one 72-hour free trial (Starter limits). It
 * needs a verified email, and each email gets one trial. When it ends, the
 * tools lock until the user picks one of the three paid plans.
 */

export const TRIAL_HOURS = 72;
export const TRIAL_MS = TRIAL_HOURS * 60 * 60 * 1000;

const HOUR = 60 * 60 * 1000;

/** The three feedback check-ins during the trial, timed from its start. */
export const TRIAL_FEEDBACK_STAGES = [
  { id: "trial_3h", afterMs: 3 * HOUR, label: "First impressions" },
  { id: "trial_2d", afterMs: 48 * HOUR, label: "Two days in" },
  // Last day: 6 hours before the trial ends, so there's still time to act on it.
  { id: "trial_last", afterMs: TRIAL_MS - 6 * HOUR, label: "Last day of your trial" },
] as const;

export type TrialFeedbackStage = (typeof TRIAL_FEEDBACK_STAGES)[number]["id"];

export const isTrialStage = (s: string | undefined | null): s is TrialFeedbackStage =>
  TRIAL_FEEDBACK_STAGES.some((x) => x.id === s);

/** The latest trial check-in that has opened by `now`, or null. */
export const currentTrialStage = (startedAt: number, now: number) => {
  const reached = TRIAL_FEEDBACK_STAGES.filter((st) => now >= startedAt + st.afterMs);
  return reached[reached.length - 1] ?? null;
};

/** When the next trial check-in opens after `now`, or null. */
export const nextTrialStageAt = (startedAt: number, now: number): number | null => {
  const next = TRIAL_FEEDBACK_STAGES.find((st) => now < startedAt + st.afterMs);
  return next ? startedAt + next.afterMs : null;
};

/** "2d 5h", "5h 12m", "12m" — time left until `endsAt`. */
export const formatTimeLeft = (endsAt: number, now: number): string => {
  const ms = Math.max(0, endsAt - now);
  const m = Math.floor(ms / 60000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${mm}m`;
  return `${mm}m`;
};
