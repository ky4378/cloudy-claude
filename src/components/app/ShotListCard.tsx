import { Button } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import { FRAMING_META, TEXT_SAFE_ZONE_TIP, toFraming, type Framing } from "@/convex/lib/shotList";
import { cn } from "@/lib/utils";
import { useAction, useMutation } from "convex/react";
import { Camera, Check, Clapperboard, Copy, Loader2, Music2, RefreshCw, Sparkles, Timer, Type } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { GuidedCamera, requestMotionPermission } from "./GuidedCamera";
import { copyText, errorMessage, type Post } from "./useAppData";

type ShotList = NonNullable<Post["shotList"]>;

// ---------------------------------------------------------------------------
// Shoot tile — opens the guided camera for a clip.
// ---------------------------------------------------------------------------

function ShootTile({ framing, onClick }: { framing: Framing; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Film this clip with the camera guide (${FRAMING_META[framing].label})`}
      className="group flex h-28 w-16 shrink-0 flex-col items-center justify-center gap-1.5 rounded-[14px] border-2 border-ink bg-ink text-white transition-transform hover:scale-[1.03] active:scale-95"
    >
      <Camera className="size-5" />
      <span className="text-[11px] font-semibold">Shoot</span>
      <span className="px-1 text-center text-[9px] leading-tight text-white/60">{FRAMING_META[framing].label}</span>
    </button>
  );
}

// ---------------------------------------------------------------------------

const asText = (post: Post, sl: ShotList) =>
  [
    `${post.title} — Point & Shoot shot list`,
    `Goal: ${sl.goal} | Filming time: ${sl.filmingTime} | Video length: ${sl.videoLength}`,
    "",
    ...sl.clips.flatMap((c, i) => [
      `Clip ${i + 1} (${c.label}) ${c.start}–${c.end} · ${FRAMING_META[toFraming(c.framing)].label}`,
      `  Camera: ${c.camera}`,
      `  Film: ${c.action}`,
      c.onScreenText ? `  Text (${c.textPlacement}): ${c.onScreenText}` : "",
    ]),
    "",
    `Audio: ${sl.audio}`,
  ]
    .filter((l) => l !== "")
    .join("\n");

export function ShotListCard({ post, disabled }: { post: Post; disabled?: boolean }) {
  const generate = useAction(api.ai.generateShotList);
  const toggle = useMutation(api.businesses.toggleClipFilmed);
  const [busy, setBusy] = useState(false);
  const [cameraClip, setCameraClip] = useState<number | null>(null);
  const sl = post.shotList;

  const openCamera = async (i: number) => {
    await requestMotionPermission(); // iOS asks for tilt access only from a tap
    setCameraClip(i);
  };

  const build = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await generate({ postId: post._id });
      toast.success("Shot list ready — grab your phone");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <div className="flex items-center justify-between gap-2">
      <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-secondary-text">
        <Clapperboard className="size-3.5 text-forest-600" />
        Point &amp; Shoot shot list
      </p>
      {sl && (
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 rounded-lg px-2 text-xs text-secondary-text"
            disabled={busy || disabled}
            onClick={build}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Redo
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 rounded-lg px-2 text-xs text-secondary-text"
            onClick={async () => {
              if (await copyText(asText(post, sl))) toast.success("Shot list copied");
              else toast.error("Couldn't copy");
            }}
          >
            <Copy className="size-3.5" />
            Copy
          </Button>
        </div>
      )}
    </div>
  );

  if (!sl) {
    return (
      <section className="rounded-2xl border border-hairline bg-white p-4">
        {header}
        <p className="mt-2 text-sm leading-relaxed text-ink">
          Not sure how to film this? Get 3–4 short clips with exactly where to hold your phone, what to film,
          the text to put on screen and when to cut. Takes about 3 minutes to shoot.
        </p>
        <Button className="mt-3 rounded-full" size="sm" disabled={busy || disabled} onClick={build}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {busy ? "Planning your shots…" : "Make my shot list"}
        </Button>
      </section>
    );
  }

  const filmed = new Set(sl.filmed);
  const doneCount = sl.clips.filter((_, i) => filmed.has(i)).length;
  const allDone = doneCount === sl.clips.length;

  return (
    <section className="rounded-2xl border border-hairline bg-white p-4">
      {header}

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        {[
          ["Goal", sl.goal],
          ["Filming time", sl.filmingTime],
          ["Video length", sl.videoLength],
        ].map(([k, val]) => (
          <div key={k} className="rounded-xl bg-paper px-2 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-secondary-text">{k}</p>
            <p className="mt-0.5 text-xs font-medium leading-snug text-ink">{val}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between text-xs text-secondary-text">
        <span>Template: <span className="font-medium text-ink">{sl.template}</span></span>
        <span className={cn("font-medium", allDone ? "text-forest-700" : "text-ink")}>
          {allDone ? "All clips filmed ✓" : `${doneCount} of ${sl.clips.length} filmed`}
        </span>
      </div>

      <Button className="mt-3 w-full rounded-full" size="sm" onClick={() => void openCamera(Math.max(0, sl.clips.findIndex((_, i) => !filmed.has(i))))}>
        <Camera className="size-4" />
        {doneCount === 0 ? "Start filming with the AI camera guide" : allDone ? "Reshoot with the camera guide" : `Film clip ${sl.clips.findIndex((_, i) => !filmed.has(i)) + 1} with the camera guide`}
      </Button>

      {cameraClip !== null && (
        <GuidedCamera post={post} shotList={sl} startClip={cameraClip} onClose={() => setCameraClip(null)} />
      )}

      <ol className="mt-3 space-y-3">
        {sl.clips.map((c, i) => {
          const framing = toFraming(c.framing);
          const isDone = filmed.has(i);
          return (
            <li
              key={i}
              className={cn(
                "rounded-xl border border-hairline p-3 transition-colors",
                isDone ? "bg-sage/60" : "bg-white",
              )}
            >
              <div className="flex gap-3">
                <ShootTile framing={framing} onClick={() => void openCamera(i)} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        Clip {i + 1} · {c.label}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-secondary-text">
                        <Timer className="size-3" /> {c.start}–{c.end} · {FRAMING_META[framing].label}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-pressed={isDone}
                      aria-label={isDone ? `Unmark clip ${i + 1} as filmed` : `Mark clip ${i + 1} as filmed`}
                      onClick={() =>
                        toggle({ postId: post._id, clip: i, filmed: !isDone }).catch((e) =>
                          toast.error(errorMessage(e)),
                        )
                      }
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                        isDone
                          ? "border-ink bg-ink text-white"
                          : "border-hairline bg-white text-secondary-text hover:border-ink hover:text-ink",
                      )}
                    >
                      <Check className="size-3" />
                      {isDone ? "Filmed" : "Filmed?"}
                    </button>
                  </div>
                  <dl className="mt-2 space-y-1.5 text-sm leading-snug text-ink">
                    <div>
                      <dt className="text-[10px] font-semibold uppercase tracking-wider text-secondary-text">Phone</dt>
                      <dd>{c.camera}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-semibold uppercase tracking-wider text-secondary-text">Film this</dt>
                      <dd>{c.action}</dd>
                    </div>
                    {c.onScreenText && (
                      <div>
                        <dt className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-secondary-text">
                          <Type className="size-3" /> On-screen text · {c.textPlacement === "center" ? "middle" : "top"}
                        </dt>
                        <dd className="mt-0.5 flex items-start gap-1">
                          <span className="rounded-md bg-cream px-1.5 py-0.5 font-medium">{c.onScreenText}</span>
                          <button
                            type="button"
                            aria-label="Copy on-screen text"
                            className="mt-0.5 text-secondary-text hover:text-ink"
                            onClick={async () => {
                              if (await copyText(c.onScreenText)) toast.success("Text copied");
                            }}
                          >
                            <Copy className="size-3.5" />
                          </button>
                        </dd>
                      </div>
                    )}
                  </dl>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="mt-3 space-y-2 rounded-xl bg-paper p-3 text-sm leading-snug text-ink">
        <p className="flex gap-2">
          <Music2 className="mt-0.5 size-4 shrink-0 text-forest-600" />
          <span>{sl.audio}</span>
        </p>
        <p className="flex gap-2 text-xs text-secondary-text">
          <Type className="mt-0.5 size-3.5 shrink-0" />
          <span>{TEXT_SAFE_ZONE_TIP}</span>
        </p>
      </div>
    </section>
  );
}
