/**
 * Cloudy — "Point & Shoot" photo plans.
 *
 * Turns a Photo Post or Carousel idea into a shooting checklist an owner can
 * follow with their phone: one guided shot for a Photo Post, one per slide
 * for a Carousel. Each shot says where to hold the phone, what to put in the
 * frame and one styling tip. The guided camera then coaches the framing live.
 *
 * Photos are framed 4:5 portrait — the tallest Instagram feed format, so the
 * post fills the most screen.
 *
 * Pure helpers (no env access) — safe to import from the frontend for the
 * framing labels, and from "use node" modules for normalization / fallback.
 */

import type { BusinessProfile, ContentType, DayPlan } from "./strategy";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Framing presets — each maps to a guide drawn over the live camera. */
export const FRAMINGS = ["closeup", "overhead", "medium", "wide", "selfie", "pov"] as const;
export type Framing = (typeof FRAMINGS)[number];

export const FRAMING_META: Record<Framing, { label: string; hint: string }> = {
  closeup: { label: "Close-up", hint: "Phone 6–12 inches from the subject" },
  overhead: { label: "Flat lay", hint: "Phone flat, pointing straight down" },
  medium: { label: "Portrait", hint: "Waist up, phone at chest height" },
  wide: { label: "Wide shot", hint: "Whole space in frame, step back 6–10 feet" },
  selfie: { label: "Selfie", hint: "Front camera, arm's length, eye level" },
  pov: { label: "In hand", hint: "Hold the product out toward the lens" },
};

/** Instagram feed portrait: 1080 × 1350. */
export const PHOTO_ASPECT = 4 / 5;

/** Formats that get a photo plan. */
export const PHOTO_PLAN_TYPES: ContentType[] = ["Photo Post", "Carousel"];
export const hasPhotoPlan = (t: ContentType) => PHOTO_PLAN_TYPES.includes(t);

export interface PhotoShot {
  /** Role of the shot, e.g. "The Hero", "Slide 2 · The Detail". */
  label: string;
  framing: Framing;
  /** Plain-English phone placement, no jargon. */
  camera: string;
  /** What should be in the frame. */
  subject: string;
  /** One styling tip: light, background, props. */
  styling: string;
}

export interface PhotoPlan {
  generatedAt: number;
  source: "ai" | "engine";
  /** Which reusable shot template it follows, e.g. "The Flat Lay". */
  template: string;
  goal: string;
  shootTime: string;
  shots: PhotoShot[];
  /** Indexes of shots the owner has ticked as taken. */
  taken: number[];
}

// ---------------------------------------------------------------------------
// Reusable shot templates — the AI picks one and fills in niche specifics.
// ---------------------------------------------------------------------------

export interface PhotoTemplate {
  name: string;
  kind: "single" | "carousel";
  bestFor: string;
  shots: { label: string; framing: Framing; beat: string }[];
}

export const PHOTO_TEMPLATES: PhotoTemplate[] = [
  // ── Single photo ───────────────────────────────────────────────────
  {
    name: "The Hero Close-Up",
    kind: "single",
    bestFor: "making one product look irresistible",
    shots: [{ label: "The Hero", framing: "closeup", beat: "your signature item filling most of the frame, side-lit by a window" }],
  },
  {
    name: "The Flat Lay",
    kind: "single",
    bestFor: "products with ingredients, tools or accessories",
    shots: [{ label: "The Flat Lay", framing: "overhead", beat: "the product in the middle with 2–3 props around it on a clean surface" }],
  },
  {
    name: "The In-Hand Shot",
    kind: "single",
    bestFor: "drinks, takeaway, small retail items",
    shots: [{ label: "In Hand", framing: "pov", beat: "the product held out toward the lens against a soft, blurry background" }],
  },
  {
    name: "The Owner Portrait",
    kind: "single",
    bestFor: "trust, announcements, the face behind the business",
    shots: [{ label: "The Portrait", framing: "medium", beat: "you at your counter or station, smiling, holding your best seller" }],
  },
  {
    name: "The Shopfront",
    kind: "single",
    bestFor: "openings, new hours, helping people find you",
    shots: [{ label: "The Shopfront", framing: "wide", beat: "the front of the shop in daylight with the door open and sign readable" }],
  },
  {
    name: "The Customer Moment",
    kind: "single",
    bestFor: "social proof, regulars, reviews",
    shots: [{ label: "The Moment", framing: "medium", beat: "a customer enjoying the product (ask first!)" }],
  },
  // ── Carousel ───────────────────────────────────────────────────────
  {
    name: "The 3-Step Process",
    kind: "carousel",
    bestFor: "how it's made, a service routine, tips",
    shots: [
      { label: "Cover · The Result", framing: "closeup", beat: "the finished result looking its best" },
      { label: "Step 1", framing: "overhead", beat: "everything you start with, laid out" },
      { label: "Step 2", framing: "closeup", beat: "hands doing the key step" },
      { label: "Step 3", framing: "medium", beat: "the finished result handed over or in use" },
    ],
  },
  {
    name: "Before & After",
    kind: "carousel",
    bestFor: "transformations, cleaning, styling, repairs",
    shots: [
      { label: "Cover · The After", framing: "medium", beat: "the finished result (lead with the best slide)" },
      { label: "The Before", framing: "medium", beat: "the starting point from the exact same angle" },
      { label: "The Detail", framing: "closeup", beat: "the finishing touch up close" },
    ],
  },
  {
    name: "The Lineup",
    kind: "carousel",
    bestFor: "menus, new collections, best sellers, price lists",
    shots: [
      { label: "Cover · The Lineup", framing: "overhead", beat: "every item in a neat row or grid" },
      { label: "Pick 1", framing: "closeup", beat: "the best seller on its own" },
      { label: "Pick 2", framing: "closeup", beat: "the second favourite, same angle and background" },
      { label: "Pick 3", framing: "pov", beat: "the newest item held in hand" },
    ],
  },
  {
    name: "Meet the Maker",
    kind: "carousel",
    bestFor: "story, trust, introducing yourself or the team",
    shots: [
      { label: "Cover · Hello", framing: "medium", beat: "you at your station, looking at the camera" },
      { label: "The Craft", framing: "closeup", beat: "your hands at work" },
      { label: "The Space", framing: "wide", beat: "the whole shop from the doorway" },
      { label: "The Signature", framing: "closeup", beat: "the thing you're proudest of" },
    ],
  },
  {
    name: "Behind the Scenes",
    kind: "carousel",
    bestFor: "morning prep, opening routine, deliveries",
    shots: [
      { label: "Cover · First Light", framing: "wide", beat: "the shop before opening, lights just on" },
      { label: "The Prep", framing: "overhead", beat: "ingredients or tools ready to go" },
      { label: "The Work", framing: "closeup", beat: "hands mid-task" },
      { label: "Ready", framing: "medium", beat: "you or the team ready for customers" },
    ],
  },
  {
    name: "This or That",
    kind: "carousel",
    bestFor: "engagement, comparing two products or styles",
    shots: [
      { label: "Cover · Both", framing: "overhead", beat: "both options side by side" },
      { label: "Option A", framing: "closeup", beat: "the first option on its own" },
      { label: "Option B", framing: "closeup", beat: "the second option, same angle and background" },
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
  "flat lay": "overhead",
  "flat-lay": "overhead",
  "bird's-eye": "overhead",
  portrait: "medium",
  mid: "medium",
  waist: "medium",
  establishing: "wide",
  shopfront: "wide",
  "in hand": "pov",
  "in-hand": "pov",
  hand: "pov",
  "first-person": "pov",
};

export function toFraming(raw: unknown): Framing {
  const s = String(raw ?? "").toLowerCase().trim();
  if ((FRAMINGS as readonly string[]).includes(s)) return s as Framing;
  for (const [alias, f] of Object.entries(FRAMING_ALIASES)) if (s.includes(alias)) return f;
  for (const f of FRAMINGS) if (s.includes(f)) return f;
  return "closeup";
}

/** How many shots each format gets. */
export const shotRange = (t: ContentType): [number, number] => (t === "Carousel" ? [3, 5] : [1, 1]);

export function normalizePhotoPlan(
  raw: unknown,
  post: Pick<DayPlan, "goal" | "contentType">,
): PhotoPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const [min, max] = shotRange(post.contentType);
  const shots = (Array.isArray(r.shots) ? r.shots : [])
    .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
    .map((s, i) => ({
      label: str(s.label, max === 1 ? "The Hero" : i === 0 ? "Cover" : `Slide ${i + 1}`),
      framing: toFraming(s.framing),
      camera: str(s.camera, ""),
      subject: str(s.subject, ""),
      styling: str(s.styling, ""),
    }))
    .filter((s) => s.camera && s.subject)
    .slice(0, max);
  if (shots.length < min) return null;
  return {
    generatedAt: Date.now(),
    source: "ai",
    template: str(r.template, "Custom"),
    goal: str(r.goal, post.goal),
    shootTime: str(r.shootTime, shots.length === 1 ? "2 minutes" : `${shots.length + 1} minutes`),
    shots,
    taken: [],
  };
}

// ---------------------------------------------------------------------------
// Deterministic fallback — always succeeds.
// ---------------------------------------------------------------------------

function pickTemplate(post: Pick<DayPlan, "title" | "subject" | "goal" | "contentType">): PhotoTemplate {
  const text = `${post.title} ${post.subject} ${post.goal}`.toLowerCase();
  const by = (name: string) => PHOTO_TEMPLATES.find((t) => t.name === name)!;
  if (post.contentType === "Carousel") {
    if (/\bbefore\b|\bafter\b|transform/.test(text)) return by("Before & After");
    if (/\bhow\b|\bsteps?\b|process|made|recipe|\btips?\b/.test(text)) return by("The 3-Step Process");
    if (/behind|prep|morning|routine|bts/.test(text)) return by("Behind the Scenes");
    if (/\bvs\b|this or that|choose|favou?rite/.test(text)) return by("This or That");
    if (/\bstory\b|\bwhy\b|\bmeet\b|owner|team/.test(text)) return by("Meet the Maker");
    return by("The Lineup");
  }
  if (/\bmeet\b|owner|team|\bstory\b|announce/.test(text)) return by("The Owner Portrait");
  if (/review|customer|regular|thank/.test(text)) return by("The Customer Moment");
  if (/opening|hours|visit|find us|location|shop front|storefront/.test(text)) return by("The Shopfront");
  if (/drink|coffee|latte|takeaway|to go|smoothie/.test(text)) return by("The In-Hand Shot");
  if (/ingredient|kit|set|bundle|collection|flat ?lay/.test(text)) return by("The Flat Lay");
  return by("The Hero Close-Up");
}

const CAMERA_LINE: Record<Framing, string> = {
  closeup: "Hold the phone about 6–12 inches away, slightly above the subject. Tap the screen to focus.",
  overhead: "Hold the phone flat, directly above, screen facing you. Stand on a chair if you need the height.",
  medium: "Hold the phone at chest height about 4 feet back, or prop it on a shelf and use the 3-second timer.",
  wide: "Stand 6–10 feet back, across the street for a shopfront. Hold the phone upright at chest height.",
  selfie: "Flip to the front camera, hold it at arm's length just above eye level, facing a window.",
  pov: "Hold the product in one hand at arm's length and the phone in the other, about a foot from the product.",
};

const STYLING_LINE: Record<Framing, string> = {
  closeup: "Shoot next to a window with the light coming from the side. Wipe the lens first.",
  overhead: "Use a plain surface (wood, marble, linen) and leave a little space around the edges.",
  medium: "Face a window so the light is on the face, and clear clutter from behind.",
  wide: "Shoot in daylight, not under shadow — mid-morning or late afternoon is softest.",
  selfie: "Window light on your face, nothing distracting behind your head.",
  pov: "Point at a busy background a few feet away so it blurs and the product pops.",
};

export function fallbackPhotoPlan(
  p: BusinessProfile,
  post: Pick<DayPlan, "title" | "subject" | "goal" | "contentType">,
): PhotoPlan {
  const tpl = pickTemplate(post);
  const product = p.products[0] ?? post.subject;
  const shots = tpl.shots.map((s, i) => ({
    label: s.label,
    framing: s.framing,
    camera: CAMERA_LINE[s.framing],
    subject: `${s.beat.charAt(0).toUpperCase()}${s.beat.slice(1)}.${i === 0 ? ` Make your ${product} the star.` : ""}`,
    styling: STYLING_LINE[s.framing],
  }));
  return {
    generatedAt: Date.now(),
    source: "engine",
    template: tpl.name,
    goal: post.goal,
    shootTime: shots.length === 1 ? "2 minutes" : `${shots.length + 1} minutes`,
    shots,
    taken: [],
  };
}

/** Prompt block listing the templates for the model. */
export const photoTemplatePrompt = (kind: "single" | "carousel") =>
  PHOTO_TEMPLATES.filter((t) => t.kind === kind)
    .map((t) => `- ${t.name} (${t.bestFor}): ${t.shots.map((s) => `${s.label} [${s.framing}] ${s.beat}`).join(" → ")}`)
    .join("\n");
