import { getAuthUserId } from "@convex-dev/auth/server";
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { isTrialStage, TRIAL_FEEDBACK_STAGES } from "./lib/trial";

// Feedback cadence:
// 1. First check-in: 48 hours after the business is created.
// 2. Every subsequent check-in: every 7 days after the last submission.
const FIRST_ASK_DELAY_MS = 48 * 60 * 60 * 1000;          // 48 hours
const RECURRING_ASK_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days recurring

/**
 * Whether the current user's business is due for a feedback check-in.
 * Due = it's been at least a day since signup with no submission yet, or the
 * last submission is more than a month old.
 */
export const feedbackStatus = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const business = await ctx.db
      .query("businesses")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .first();
    if (!business) return null;
    const submissions = await ctx.db
      .query("feedback")
      .withIndex("by_business", (q) => q.eq("businessId", business._id))
      .order("desc")
      .collect();
    const last = submissions[0] ?? null;

    // During the free trial: three check-ins (3 hours, 2 days, last day).
    const sub = await ctx.db
      .query("subscriptions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    // Free access (sub.comp) uses the regular cadence instead.
    if (sub && !sub.stripeSubscriptionId && !sub.comp && typeof sub.trialEndsAt === "number") {
      const startedAt = sub.currentPeriodStart ?? sub.createdAt;
      const now = Date.now();
      const reached = TRIAL_FEEDBACK_STAGES.filter((st) => now >= startedAt + st.afterMs);
      const current = reached[reached.length - 1] ?? null;
      const answered = current !== null && submissions.some((s) => s.stage === current.id);
      const next = TRIAL_FEEDBACK_STAGES.find((st) => now < startedAt + st.afterMs) ?? null;
      return {
        due: current !== null && !answered,
        stage: current?.id ?? null,
        stageLabel: current?.label ?? null,
        // When the next check-in opens, so the app can re-check then.
        nextAt: next ? startedAt + next.afterMs : null,
        trialEndsAt: sub.trialEndsAt,
        trialStartedAt: startedAt as number | null,
        answeredStages: submissions.flatMap((s) => (s.stage ? [s.stage] : [])),
        lastSubmittedAt: last?.createdAt ?? null,
        count: submissions.length,
        createdAt: business.createdAt,
      };
    }

    let due = false;
    if (last === null) {
      // No feedback submitted yet → first ask after 48 hours.
      due = Date.now() - business.createdAt >= FIRST_ASK_DELAY_MS;
    } else {
      // After first submission → ask again every 7 days.
      due = Date.now() - last.createdAt >= RECURRING_ASK_INTERVAL_MS;
    }
    return {
      due,
      stage: null,
      stageLabel: null,
      nextAt: null,
      trialEndsAt: null,
      trialStartedAt: null,
      answeredStages: [] as string[],
      lastSubmittedAt: last?.createdAt ?? null,
      count: submissions.length,
      createdAt: business.createdAt,
    };
  },
});

/**
 * The user's past feedback submissions (newest first), plus the business
 * signup date so the feedback page can explain the cadence.
 */
export const getMyFeedback = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const business = await ctx.db
      .query("businesses")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .first();
    if (!business) return null;
    const submissions = await ctx.db
      .query("feedback")
      .withIndex("by_business", (q) => q.eq("businessId", business._id))
      .order("desc")
      .collect();
    return {
      businessName: business.businessName,
      createdAt: business.createdAt,
      submissions: submissions.map((s) => ({
        rating: s.rating,
        whatWorks: s.whatWorks ?? null,
        improve: s.improve ?? null,
        createdAt: s.createdAt,
      })),
    };
  },
});

export const submitFeedback = mutation({
  args: {
    rating: v.number(),
    whatWorks: v.optional(v.string()),
    improve: v.optional(v.string()),
    stage: v.optional(v.string()),
  },
  handler: async (ctx, { rating, whatWorks, improve, stage }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Not authenticated");
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new Error("Rating must be a whole number between 1 and 5");
    }
    const business = await ctx.db
      .query("businesses")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .first();
    if (!business) throw new Error("No business found");
    await ctx.db.insert("feedback", {
      userId,
      businessId: business._id,
      rating,
      whatWorks: whatWorks?.trim() || undefined,
      improve: improve?.trim() || undefined,
      stage: isTrialStage(stage) ? stage : undefined,
      createdAt: Date.now(),
    });
  },
});
