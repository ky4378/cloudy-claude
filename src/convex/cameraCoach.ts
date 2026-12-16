/**
 * Cloudy — Point & Shoot camera coach.
 *
 * The owner points their phone at the shot for a Photo Post or Carousel
 * slide; every ~1.5s the app sends a small, low-detail frame here and gets
 * back one short nudge ("Move a little
 * left", "Get closer", "Perfect — take it"). Phone tilt / level checks run
 * on the device itself, so this only judges composition.
 */

"use node";

import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { AI_CONFIGURED, chat, parseJson } from "./lib/ai";
import { FRAMING_META, toFraming } from "./lib/photoPlan";

export const MOVES = [
  "left",
  "right",
  "up",
  "down",
  "closer",
  "back",
  "tilt_up",
  "tilt_down",
  "light",
  "hold",
  "find",
] as const;
export type Move = (typeof MOVES)[number];

type SessionInfo = { sessionId: Id<"cameraSessions">; expiresAt: number; aiEnabled: boolean };
type FrameResult =
  | { status: "expired" | "off" | "error" }
  | { status: "ok"; move: Move; tip: string; score: number; ready: boolean };

/** Open (or reuse) a guided-camera session for a post. */
export const startSession = action({
  args: { postId: v.id("posts") },
  handler: async (ctx, { postId }): Promise<SessionInfo> => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Not authenticated");
    const post: Doc<"posts"> | null = await ctx.runQuery(internal.businesses.getPostById, { id: postId });
    if (!post) throw new Error("Post not found");
    const business: Doc<"businesses"> | null = await ctx.runQuery(internal.businesses.getBusinessById, { id: post.businessId });
    if (!business || business.userId !== userId) throw new Error("Business not found");

    const live: { sessionId: Id<"cameraSessions">; expiresAt: number } | null = await ctx.runMutation(internal.cameraSessions.findActive, { userId, postId });
    if (live) return { ...live, aiEnabled: AI_CONFIGURED };

    const check = await ctx.runQuery(internal.billing.canUseFeature, { userId, feature: "cameraCoach" });
    if (!check.ok) throw new Error(check.reason);
    const created: { sessionId: Id<"cameraSessions">; expiresAt: number } = await ctx.runMutation(internal.cameraSessions.create, { userId, postId });
    await ctx.runMutation(internal.billing.incrementUsage, {
      userId,
      feature: "cameraCoach",
      businessId: business._id,
    });
    return { ...created, aiEnabled: AI_CONFIGURED };
  },
});

/** Judge one camera frame against the shot's brief. */
export const checkFrame = action({
  args: {
    sessionId: v.id("cameraSessions"),
    shot: v.number(),
    /** Base64 JPEG (no data: prefix) of what the owner sees on screen, ~320×400. */
    image: v.string(),
    camera: v.union(v.literal("rear"), v.literal("front")),
  },
  handler: async (ctx, { sessionId, shot, image, camera }): Promise<FrameResult> => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Not authenticated");
    if (image.length > 400_000) throw new Error("Frame too large");

    const used = await ctx.runMutation(internal.cameraSessions.consume, { sessionId, userId });
    if (!used.ok) return { status: "expired" as const };
    if (!AI_CONFIGURED) return { status: "off" as const };

    const post: Doc<"posts"> | null = await ctx.runQuery(internal.businesses.getPostById, { id: used.postId });
    const c = post?.photoPlan?.shots[shot];
    if (!post || !c) return { status: "off" as const };
    const total = post.photoPlan?.shots.length ?? 1;
    const framing = toFraming(c.framing);

    const content = await chat(
      [
        {
          role: "system",
          content: `You are a friendly camera coach standing next to a small-business owner who is taking a photo for an Instagram feed post on their phone. You see exactly what is on their screen right now — the 4:5 portrait frame that will be saved. Give ONE short, physical instruction that gets the shot closer to the brief. Be encouraging and plain-spoken — no film jargon.

Directions are from the owner's point of view, as physical phone movements: "left" = move/pan the phone to their left so the subject shifts right on screen; "right" = the opposite; "up"/"down" = raise/lower the phone; "closer"/"back" = move the phone toward/away from the subject; "tilt_up"/"tilt_down" = angle the lens up/down; "light" = find more light (move toward a window / turn on lights); "find" = the subject isn't in frame at all; "hold" = it matches the brief, keep still.

Judge composition (subject placement and size, angle, straightness), light and clutter. Score 0–10 how well the frame matches the brief. Only say "hold" with score ≥ 8. Return ONLY JSON: {"move": "...", "tip": "max 7 words", "score": 0-10}`,
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `SHOT BRIEF — ${total > 1 ? `Carousel slide ${shot + 1} of ${total}` : "Photo"} (${c.label})
Framing: ${FRAMING_META[framing].label} — ${FRAMING_META[framing].hint}
Phone placement: ${c.camera}
What should be in the shot: ${c.subject}
Styling: ${c.styling}
Camera: ${camera === "front" ? "front (selfie) camera, shown mirrored like a mirror" : "rear camera"}`,
            },
            {
              type: "image_url",
              image_url: { url: `data:image/jpeg;base64,${image}`, detail: "low" },
            },
          ],
        },
      ],
      { maxTokens: 80, temperature: 0.2, json: true, timeoutMs: 12_000 },
    );
    const raw = content ? parseJson<{ move?: unknown; tip?: unknown; score?: unknown }>(content) : null;
    if (!raw) return { status: "error" as const };

    const move = (MOVES as readonly string[]).includes(String(raw.move)) ? (raw.move as Move) : "hold";
    const score = Math.max(0, Math.min(10, Number(raw.score) || 0));
    const tip =
      typeof raw.tip === "string" && raw.tip.trim()
        ? raw.tip.trim().split(/\s+/).slice(0, 9).join(" ")
        : move === "hold"
          ? "Looks great — hold still"
          : "Adjust the shot";
    return {
      status: "ok" as const,
      move,
      tip,
      score,
      ready: move === "hold" && score >= 8,
    };
  },
});
