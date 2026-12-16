import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery, mutation } from "./_generated/server";
import { TRIAL_FEEDBACK_STAGES, TRIAL_HOURS, TRIAL_MS, type TrialFeedbackStage } from "./lib/trial";

/**
 * 72-hour free trial.
 *
 * startTrial gives a signed-in user with a verified email Starter limits for
 * 72 hours, once per email. It also schedules three feedback emails (3 hours
 * in, 2 days in, and on the last day); the same check-ins appear in the app.
 * When the trial ends, billing.canUseFeature blocks the AI tools and the app
 * sends the user to choose a paid plan.
 */

export const startTrial = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new ConvexError("Please sign in first.");
    const user = await ctx.db.get(userId);
    const email = user?.email?.trim().toLowerCase();
    if (!email) {
      throw new ConvexError("Add your email address to start the free trial.");
    }

    const existingSub = await ctx.db
      .query("subscriptions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    if (existingSub?.stripeSubscriptionId) {
      throw new ConvexError("You already have a paid plan.");
    }
    if (existingSub?.comp && (existingSub.trialEndsAt ?? 0) > Date.now()) {
      throw new ConvexError("You already have free access to Cloudy.");
    }
    const usedByUser = await ctx.db
      .query("trials")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    const usedByEmail = await ctx.db
      .query("trials")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    if (usedByUser || usedByEmail) {
      throw new ConvexError("You've already used your free trial. Choose a plan to keep going.");
    }

    const business = await ctx.db
      .query("businesses")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .first();

    const now = Date.now();
    const endsAt = now + TRIAL_MS;
    await ctx.db.insert("trials", { userId, email, startedAt: now, endsAt, emailsSent: [] });

    const row = {
      plan: "starter",
      status: "trialing",
      cancelAtPeriodEnd: false,
      currentPeriodStart: now,
      currentPeriodEnd: endsAt,
      trialEndsAt: endsAt,
      usage: {
        periodStart: now,
        credits: 0,
        plans: 0,
        strategy: 0,
        regenerations: 0,
        captions: 0,
        hashtags: 0,
        reelIdeas: 0,
        reelScripts: 0,
        trendAnalysis: 0,
        recommendations: 0,
        coachMessages: 0,
        cameraCoach: 0,
      },
      updatedAt: now,
    };
    if (existingSub) {
      await ctx.db.patch(existingSub._id, row);
    } else {
      await ctx.db.insert("subscriptions", {
        userId,
        businessId: business?._id,
        ...row,
        createdAt: now,
      });
    }

    for (const stage of TRIAL_FEEDBACK_STAGES) {
      await ctx.scheduler.runAt(now + stage.afterMs, internal.trial.sendFeedbackEmail, {
        userId,
        stage: stage.id,
      });
    }
    return { endsAt };
  },
});

// ---------------------------------------------------------------------------
// Feedback emails
// ---------------------------------------------------------------------------

export const feedbackEmailContext = internalQuery({
  args: { userId: v.id("users"), stage: v.string() },
  handler: async (ctx, { userId, stage }) => {
    const trial = await ctx.db
      .query("trials")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    if (!trial) return null;
    if ((trial.emailsSent ?? []).includes(stage)) return null;
    // Moved onto free access by an admin: the trial emails no longer apply.
    const sub = await ctx.db
      .query("subscriptions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    if (sub?.comp) return null;
    const user = await ctx.db.get(userId);
    const business = await ctx.db
      .query("businesses")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .first();
    // Skip if they already answered this check-in in the app.
    const answered = await ctx.db
      .query("feedback")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .filter((q) => q.eq(q.field("stage"), stage))
      .first();
    if (answered) return null;
    return {
      email: trial.email,
      name: user?.name ?? null,
      businessName: business?.businessName ?? null,
      endsAt: trial.endsAt,
    };
  },
});

export const markFeedbackEmailSent = internalMutation({
  args: { userId: v.id("users"), stage: v.string() },
  handler: async (ctx, { userId, stage }) => {
    const trial = await ctx.db
      .query("trials")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    if (!trial) return;
    await ctx.db.patch(trial._id, { emailsSent: [...(trial.emailsSent ?? []), stage] });
  },
});

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const emailCopy = (
  stage: TrialFeedbackStage,
  who: string,
  hoursLeft: number,
): { subject: string; intro: string } => {
  switch (stage) {
    case "trial_3h":
      return {
        subject: "How's your first few hours with Cloudy?",
        intro: `Hi ${who}, you started your ${TRIAL_HOURS}-hour Cloudy trial a few hours ago. What do you think so far? Anything confusing, missing, or that you'd like us to do better?`,
      };
    case "trial_2d":
      return {
        subject: "Two days in: what can we do better?",
        intro: `Hi ${who}, you're two days into your Cloudy trial. We'd love to hear what's working for you and what we should improve.`,
      };
    case "trial_last":
      return {
        subject: "Last day of your Cloudy trial: one quick question",
        intro: `Hi ${who}, your free trial ends in about ${hoursLeft} hours. Before it does, tell us what we could do better. If you'd like to keep using Cloudy, you can choose a Starter, Growth or Pro plan any time.`,
      };
  }
};

export const sendFeedbackEmail = internalAction({
  args: { userId: v.id("users"), stage: v.string() },
  handler: async (ctx, { userId, stage }) => {
    const info = await ctx.runQuery(internal.trial.feedbackEmailContext, { userId, stage });
    if (!info) return;
    const key = process.env.RESEND_API_KEY;
    if (!key) {
      console.warn(`[trial] RESEND_API_KEY not set; skipped ${stage} feedback email to user ${userId}`);
      return;
    }
    const from = process.env.RESEND_FROM ?? "Cloudy <onboarding@resend.dev>";
    const site = (process.env.SITE_URL ?? "https://www.cloudyco.cloud").replace(/\/$/, "");
    const who = info.name || info.businessName || "there";
    const hoursLeft = Math.max(1, Math.round((info.endsAt - Date.now()) / 3_600_000));
    const { subject, intro } = emailCopy(stage as TrialFeedbackStage, who, hoursLeft);
    const feedbackUrl = `${site}/dashboard/feedback?stage=${encodeURIComponent(stage)}`;
    const plansUrl = `${site}/dashboard/billing`;
    const isLast = stage === "trial_last";

    const html = `<div style="font-family: Arial, Helvetica, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #1f2937;">
  <h2 style="margin: 0 0 12px; font-size: 20px;">${escapeHtml(subject)}</h2>
  <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6;">${escapeHtml(intro)}</p>
  <p style="margin: 0 0 20px;"><a href="${feedbackUrl}" style="display: inline-block; background: #171717; color: #ffffff; padding: 12px 20px; border-radius: 999px; text-decoration: none; font-size: 14px; font-weight: 600;">Share feedback (1 minute)</a></p>
  ${isLast ? `<p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6;">Want to keep going? <a href="${plansUrl}" style="color: #214D3C; font-weight: 600;">See the plans</a>.</p>` : ""}
  <p style="margin: 0; font-size: 12px; color: #6b7280; line-height: 1.6;">You can also just reply to this email. Thank you for helping us make Cloudy better.</p>
</div>`;
    const text = `${intro}\n\nShare feedback: ${feedbackUrl}${isLast ? `\n\nSee the plans: ${plansUrl}` : ""}\n\nYou can also just reply to this email.`;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [info.email], subject, html, text }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error(`[trial] ${stage} feedback email failed (${res.status}): ${body}`);
      return;
    }
    await ctx.runMutation(internal.trial.markFeedbackEmailSent, { userId, stage });
  },
});
