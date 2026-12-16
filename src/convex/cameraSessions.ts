/**
 * Cloudy — guided-camera sessions (Point & Shoot camera coach).
 *
 * Opening the camera for a post costs one credit and creates a session; the
 * live AI framing checks that follow are free until the session expires or
 * hits its cap. Re-opening the camera for the same post while a session is
 * live reuses it.
 */

import { v } from "convex/values";
import { internalMutation } from "./_generated/server";

export const SESSION_MS = 15 * 60 * 1000;
export const MAX_CALLS = 240; // ≈ 6 minutes of continuous guidance at one check / 1.5s

export const findActive = internalMutation({
  args: { userId: v.id("users"), postId: v.id("posts") },
  handler: async (ctx, { userId, postId }) => {
    const now = Date.now();
    const rows = await ctx.db
      .query("cameraSessions")
      .withIndex("by_user_post", (q) => q.eq("userId", userId).eq("postId", postId))
      .collect();
    const live = rows.find((r) => r.expiresAt > now && r.calls < MAX_CALLS);
    // Tidy up dead sessions for this post while we're here.
    await Promise.all(rows.filter((r) => r !== live).map((r) => ctx.db.delete(r._id)));
    return live ? { sessionId: live._id, expiresAt: live.expiresAt } : null;
  },
});

export const create = internalMutation({
  args: { userId: v.id("users"), postId: v.id("posts") },
  handler: async (ctx, { userId, postId }) => {
    const now = Date.now();
    const expiresAt = now + SESSION_MS;
    const sessionId = await ctx.db.insert("cameraSessions", {
      userId,
      postId,
      calls: 0,
      expiresAt,
      createdAt: now,
    });
    return { sessionId, expiresAt };
  },
});

/** Count one AI frame check against a session. */
export const consume = internalMutation({
  args: { sessionId: v.id("cameraSessions"), userId: v.id("users") },
  handler: async (ctx, { sessionId, userId }) => {
    const s = await ctx.db.get(sessionId);
    if (!s || s.userId !== userId) return { ok: false as const, reason: "expired" as const };
    if (s.expiresAt < Date.now() || s.calls >= MAX_CALLS) {
      return { ok: false as const, reason: "expired" as const };
    }
    await ctx.db.patch(sessionId, { calls: s.calls + 1 });
    return { ok: true as const, postId: s.postId };
  },
});
