/**
 * Cloudy — "Point & Shoot" shot lists.
 *
 * Turns a Reel idea into a filming checklist an owner can follow with a phone
 * propped against a coffee mug: 3–4 micro-clips with exact seconds, plain-
 * English framing, the action in front of the lens, on-screen text and where
 * to put it, plus an audio cue.
 *
 * Pure helpers (no env access) — safe to import from the frontend for the
 * framing labels, and from "use node" modules for normalization / fallback.
 */

import type { BusinessProfile, DayPlan } from "./strategy";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Framing presets — each maps to a reference sketch in the UI. */
export const FRAMINGS = ["closeup", "overhead", "medium", "wide", "selfie", "pov"] as const;
export type Framing = (typeof FRAMINGS)[number];

export const FRAMING_META: Record<Framing, { label: string; hint: string }> = {
  closeup: { label: "Close-up", hint: "Phone 6–12 inches from the subject" },
  overhead: { label: "Top-down", hint: "Phone flat, pointing straight down" },
  medium: { label: "Medium shot", hint: "Waist up, phone propped at chest height" },
  wide: { label: "Wide shot", hint: "Whole space in frame, step back 6–10 feet" },
  selfie: { label: "Talking to camera", hint: "Front camera, arm's length, eye level" },
  pov: { label: "POV", hint: "Phone at your eye line, film what you see" },
};

export type TextPlacement = "top" | "center";

export const TEXT_SAFE_ZONE_TIP =
  "Keep text in the top or middle of the screen — the bottom fifth and right edge get covered by the caption, likes and share buttons.";

export interface ShotClip {
  /** Role of the clip, e.g. "The Hook", "The Detail", "The Call to Action". */
  label: string;
  /** "0:00" */
  start: string;
  /** "0:03" */
  end: string;
  framing: Framing;
  /** Plain-English phone placement, no jargon. */
  camera: string;
  /** What happens in front of the lens. */
  action: string;
  /** Text to paste on this clip ("" when none). */
  onScreenText: string;
  textPlacement: TextPlacement;
}

export interface ShotList {
  generatedAt: number;
  source: "ai" | "engine";
  /** Which reusable shot template it follows, e.g. "The POV Reveal". */
  template: string;
  goal: string;
  filmingTime: string;
  videoLength: string;
  clips: ShotClip[];
  /** Music vibe + exactly when to cut. */
  audio: string;
  /** Indexes of clips the owner has ticked as filmed. */
  filmed: number[];
}

// ---------------------------------------------------------------------------
// Reusable shot templates — the AI picks one and fills in niche specifics.
// ---------------------------------------------------------------------------

export interface ShotTemplate {
  name: string;
  bestFor: string;
  clips: { label: string; framing: Framing; beat: string }[];
}

export const SHOT_TEMPLATES: ShotTemplate[] = [
  {
    name: "The POV Reveal",
    bestFor: "showing off a finished product or result",
    clips: [
      { label: "The Hook", framing: "pov", beat: "POV walk-up or hands reaching for the product" },
      { label: "The Reveal", framing: "closeup", beat: "slow tilt or turn so the best detail catches the light" },
      { label: "The Call to Action", framing: "medium", beat: "owner or customer reacts, points to camera" },
    ],
  },
  {
    name: "The 3-Step Process",
    bestFor: "how it's made, prep, a service routine",
    clips: [
      { label: "The Hook", framing: "closeup", beat: "the finished result, 1 second tease" },
      { label: "Step 1", framing: "overhead", beat: "first step from directly above" },
      { label: "Step 2", framing: "closeup", beat: "the satisfying middle step" },
      { label: "The Finish", framing: "medium", beat: "final result handed over or placed down" },
    ],
  },
  {
    name: "The Empty Chair Promo",
    bestFor: "filling quiet slots, last-minute openings",
    clips: [
      { label: "The Hook", framing: "closeup", beat: "the result customers get" },
      { label: "The Detail", framing: "overhead", beat: "a finishing touch at the station" },
      { label: "The Call to Action", framing: "wide", beat: "point to the empty chair / table / slot" },
    ],
  },
  {
    name: "Before & After",
    bestFor: "transformations, cleaning, styling, repairs",
    clips: [
      { label: "The Before", framing: "medium", beat: "the starting point, unflattering on purpose" },
      { label: "The Work", framing: "closeup", beat: "hands doing the key step" },
      { label: "The After", framing: "medium", beat: "same angle as clip 1, now finished" },
    ],
  },
  {
    name: "Behind the Counter",
    bestFor: "morning prep, opening routine, behind the scenes",
    clips: [
      { label: "The Hook", framing: "wide", beat: "lights on / door opening / first moment of the day" },
      { label: "The Prep", framing: "closeup", beat: "hands prepping the signature item" },
      { label: "The Payoff", framing: "selfie", beat: "owner says one line to camera" },
    ],
  },
  {
    name: "The Satisfying Pour",
    bestFor: "drinks, sauces, glazes, anything that pours or drips",
    clips: [
      { label: "The Hook", framing: "closeup", beat: "the pour in slow motion, side-on" },
      { label: "The Build", framing: "overhead", beat: "toppings or finishing layer added" },
      { label: "The Serve", framing: "pov", beat: "picking it up and taking it away" },
    ],
  },
  {
    name: "Customer Reaction",
    bestFor: "social proof, first bites, first look in the mirror",
    clips: [
      { label: "The Hook", framing: "closeup", beat: "the product handed over" },
      { label: "The Reaction", framing: "medium", beat: "customer's genuine reaction (ask first!)" },
      { label: "The Call to Action", framing: "closeup", beat: "the product again with the offer on screen" },
    ],
  },
  {
    name: "Owner Talks to Camera",
    bestFor: "trust, story, tips, announcements",
    clips: [
      { label: "The Hook", framing: "selfie", beat: "one bold sentence straight to camera" },
      { label: "The Proof", framing: "closeup", beat: "show the thing you're talking about" },
      { label: "The Call to Action", framing: "selfie", beat: "tell them exactly what to do next" },
    ],
  },
  {
    name: "This or That",
    bestFor: "engagement, comparing two products or styles",
    clips: [
      { label: "Option A", framing: "closeup", beat: "first option held up or placed down" },
      { label: "Option B", framing: "closeup", beat: "second option, same angle" },
      { label: "The Question", framing: "medium", beat: "both side by side, ask viewers to comment" },
    ],
  },
  {
    name: "The Walk-In Tour",
    bestFor: "awareness, new followers, showing the space",
    clips: [
      { label: "The Hook", framing: "pov", beat: "walk through the front door" },
      { label: "The Space", framing: "wide", beat: "slow pan across the room" },
      { label: "The Signature", framing: "closeup", beat: "the one thing everyone orders / books" },
    ],
  },
  {
    name: "Packing an Order",
    bestFor: "retail, takeaway, online orders",
    clips: [
      { label: "The Hook", framing: "overhead", beat: "empty bag/box, product dropped in" },
      { label: "The Details", framing: "closeup", beat: "wrapping, sticker, handwritten note" },
      { label: "The Handover", framing: "medium", beat: "handing it to the customer or courier" },
    ],
  },
  {
    name: "Day in 3 Clips",
    bestFor: "community, relatability, the people behind the brand",
    clips: [
      { label: "Morning", framing: "wide", beat: "opening up" },
      { label: "Peak Hour", framing: "pov", beat: "the busiest moment" },
      { label: "Closing", framing: "selfie", beat: "a tired, happy one-liner" },
    ],
  },
];

// ---------------------------------------------------------------------------
// Normalization of model output
// ---------------------------------------------------------------------------

const str = (x: unknown, fallback: string): string =>
  typeof x === "string" && x.trim() ? x.trim() : fallback;

const FRAMING_ALIASES: Record<string, Framing> = {
  "close-up": "closeup",
  close: "closeup",
  macro: "closeup",
  detail: "closeup",
  "top-down": "overhead",
  topdown: "overhead",
  flatlay: "overhead",
  "flat-lay": "overhead",
  "bird's-eye": "overhead",
  mid: "medium",
  "medium shot": "medium",
  waist: "medium",
  establishing: "wide",
  "wide shot": "wide",
  "talking head": "selfie",
  "to camera": "selfie",
  "first-person": "pov",
};

export function toFraming(raw: unknown): Framing {
  const s = String(raw ?? "").toLowerCase().trim();
  if ((FRAMINGS as readonly string[]).includes(s)) return s as Framing;
  for (const [alias, f] of Object.entries(FRAMING_ALIASES)) if (s.includes(alias)) return f;
  for (const f of FRAMINGS) if (s.includes(f)) return f;
  return "closeup";
}

const fmt = (sec: number) => `0:${String(sec).padStart(2, "0")}`;

/** Re-time clips back-to-back so the timestamps always add up. */
function retime(clips: Omit<ShotClip, "start" | "end">[], secondsEach: number[]): ShotClip[] {
  let t = 0;
  return clips.map((c, i) => {
    const len = secondsEach[i] ?? 3;
    const clip = { ...c, start: fmt(t), end: fmt(t + len) };
    t += len;
    return clip;
  });
}

const parseSec = (s: unknown): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export function normalizeShotList(raw: unknown, post: Pick<DayPlan, "goal">): ShotList | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const rawClips = Array.isArray(r.clips) ? r.clips : [];
  const clips = rawClips
    .filter((c): c is Record<string, unknown> => !!c && typeof c === "object")
    .slice(0, 4)
    .map((c, i) => ({
      label: str(c.label, i === 0 ? "The Hook" : `Clip ${i + 1}`),
      framing: toFraming(c.framing),
      camera: str(c.camera, ""),
      action: str(c.action, ""),
      onScreenText: typeof c.onScreenText === "string" ? c.onScreenText.trim() : "",
      textPlacement: (c.textPlacement === "center" ? "center" : "top") as TextPlacement,
      _len: (() => {
        const a = parseSec(c.start);
        const b = parseSec(c.end);
        return a !== null && b !== null && b > a && b - a <= 6 ? b - a : 3;
      })(),
    }))
    .filter((c) => c.camera && c.action);
  if (clips.length < 3) return null;

  const lens = clips.map((c) => c._len);
  const timed = retime(
    clips.map(({ _len: _ignored, ...c }) => c),
    lens,
  );
  const total = lens.reduce((a, b) => a + b, 0);

  return {
    generatedAt: Date.now(),
    source: "ai",
    template: str(r.template, "Custom"),
    goal: str(r.goal, post.goal),
    filmingTime: str(r.filmingTime, `${Math.max(3, clips.length)} minutes`),
    videoLength: `${total} seconds`,
    clips: timed,
    audio: str(
      r.audio,
      "Use any upbeat trending track; cut to each new clip on the beat.",
    ),
    filmed: [],
  };
}

// ---------------------------------------------------------------------------
// Deterministic fallback — always succeeds.
// ---------------------------------------------------------------------------

function pickTemplate(post: Pick<DayPlan, "title" | "subject" | "goal">): ShotTemplate {
  const text = `${post.title} ${post.subject} ${post.goal}`.toLowerCase();
  const by = (name: string) => SHOT_TEMPLATES.find((t) => t.name === name)!;
  if (/\bbefore\b|\bafter\b|transform/.test(text)) return by("Before & After");
  if (/behind|prep|morning|routine|bts/.test(text)) return by("Behind the Counter");
  if (/\bhow\b|\bsteps?\b|process|made|recipe/.test(text)) return by("The 3-Step Process");
  if (/slot|opening|book|appointment|available/.test(text)) return by("The Empty Chair Promo");
  if (/review|customer|reaction|regular/.test(text)) return by("Customer Reaction");
  if (/pour|drip|drink|coffee|latte|sauce/.test(text)) return by("The Satisfying Pour");
  if (/tour|space|welcome|new here|visit/.test(text)) return by("The Walk-In Tour");
  if (/\bvs\b|\bthis or that\b|choose|favou?rite/.test(text)) return by("This or That");
  if (/\border|\bpack|deliver|\bship\b/.test(text)) return by("Packing an Order");
  if (/\bstory\b|\bwhy\b|\bmeet\b|owner|\btips?\b/.test(text)) return by("Owner Talks to Camera");
  return by("The POV Reveal");
}

const CAMERA_LINE: Record<Framing, string> = {
  closeup: "Hold the phone about 6–12 inches away, slightly above the subject. Tap the screen to focus.",
  overhead: "Hold the phone flat, directly above, screen facing you. Keep both elbows tucked in to stay steady.",
  medium: "Prop the phone on a counter or shelf at chest height, about 4 feet back, so you're in frame from the waist up.",
  wide: "Stand in a corner or doorway 6–10 feet back so the whole space is in frame. Hold the phone at chest height.",
  selfie: "Flip to the front camera, hold it at arm's length at eye level, near a window so light hits your face.",
  pov: "Hold the phone at your eye line and move slowly — film exactly what you'd see walking in.",
};

export function fallbackShotList(
  p: BusinessProfile,
  post: Pick<DayPlan, "title" | "subject" | "goal" | "hook" | "cta" | "videoScript">,
): ShotList {
  const tpl = pickTemplate(post);
  const product = p.products[0] ?? post.subject;
  const overlays = post.videoScript?.textOverlays ?? [];
  const scenes = post.videoScript?.scenes ?? [];
  const n = tpl.clips.length;
  const clips = tpl.clips.map((c, i) => {
    const isFirst = i === 0;
    const isLast = i === n - 1;
    const text = isFirst
      ? post.hook ?? overlays[0] ?? post.title
      : isLast
        ? post.cta
        : overlays[i] ?? "";
    return {
      label: c.label,
      framing: c.framing,
      camera: CAMERA_LINE[c.framing],
      action: scenes[i]
        ? scenes[i].replace(/^scene\s*\d+\s*[—:-]\s*/i, "")
        : `${c.beat.charAt(0).toUpperCase()}${c.beat.slice(1)}.${isFirst ? ` Make your ${product} the star of the shot.` : ""}`,
      onScreenText: text,
      textPlacement: (isLast ? "center" : "top") as TextPlacement,
    };
  });
  const timed = retime(clips, clips.map(() => 3));
  return {
    generatedAt: Date.now(),
    source: "engine",
    template: tpl.name,
    goal: post.goal,
    filmingTime: `${n} minutes`,
    videoLength: `${n * 3} seconds`,
    clips: timed,
    audio: post.videoScript?.music
      ? `${post.videoScript.music} — cut to each new clip right on the beat.`
      : "Use any upbeat trending track from the Reels audio library; cut to each new clip right on the beat.",
    filmed: [],
  };
}

/** Prompt block listing the templates for the model. */
export const SHOT_TEMPLATE_PROMPT = SHOT_TEMPLATES.map(
  (t) =>
    `- ${t.name} (${t.bestFor}): ${t.clips.map((c) => `${c.label} [${c.framing}] ${c.beat}`).join(" → ")}`,
).join("\n");
