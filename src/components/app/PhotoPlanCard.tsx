import { Button } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import { FRAMING_META, toFraming, type Framing } from "@/convex/lib/photoPlan";
import { cn } from "@/lib/utils";
import { useAction, useMutation } from "convex/react";
import { Aperture, Camera, Check, Copy, Loader2, Paintbrush, RefreshCw, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { GuidedCamera, requestMotionPermission } from "./GuidedCamera";
import { copyText, errorMessage, type Post } from "./useAppData";

type PhotoPlan = NonNullable<Post["photoPlan"]>;

// ---------------------------------------------------------------------------
// Shoot tile — opens the guided camera for a shot. 4:5 like the photo itself.
// ---------------------------------------------------------------------------

function ShootTile({ framing, onClick }: { framing: Framing; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Take this photo with the camera guide (${FRAMING_META[framing].label})`}
      className="flex aspect-[4/5] w-[72px] shrink-0 flex-col items-center justify-center gap-1.5 self-start rounded-[12px] border-2 border-ink bg-ink text-white transition-transform hover:scale-[1.03] active:scale-95"
    >
      <Camera className="size-5" />
      <span className="text-[11px] font-semibold">Shoot</span>
      <span className="px-1 text-center text-[9px] leading-tight text-white/60">{FRAMING_META[framing].label}</span>
    </button>
  );
}

// ---------------------------------------------------------------------------

const shotName = (plan: PhotoPlan, i: number) =>
  plan.shots.length === 1 ? "The photo" : `Slide ${i + 1}`;

const asText = (post: Post, plan: PhotoPlan) =>
  [
    `${post.title} — Point & Shoot photo plan`,
    `Goal: ${plan.goal} | Shooting time: ${plan.shootTime}`,
    "",
    ...plan.shots.flatMap((s, i) => [
      `${shotName(plan, i)} (${s.label}) · ${FRAMING_META[toFraming(s.framing)].label}`,
      `  Phone: ${s.camera}`,
      `  In the frame: ${s.subject}`,
      `  Styling: ${s.styling}`,
    ]),
  ].join("\n");

export function PhotoPlanCard({ post, disabled }: { post: Post; disabled?: boolean }) {
  const generate = useAction(api.ai.generatePhotoPlan);
  const toggle = useMutation(api.businesses.toggleShotTaken);
  const [busy, setBusy] = useState(false);
  const [cameraShot, setCameraShot] = useState<number | null>(null);
  const plan = post.photoPlan;
  const isCarousel = post.contentType === "Carousel";

  const openCamera = async (i: number) => {
    await requestMotionPermission(); // iOS asks for tilt access only from a tap
    setCameraShot(i);
  };

  const build = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await generate({ postId: post._id });
      toast.success("Photo plan ready — grab your phone");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <div className="flex items-center justify-between gap-2">
      <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-secondary-text">
        <Aperture className="size-3.5 text-forest-600" />
        Point &amp; Shoot photo guide
      </p>
      {plan && (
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
              if (await copyText(asText(post, plan))) toast.success("Photo plan copied");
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

  if (!plan) {
    return (
      <section className="rounded-2xl border border-hairline bg-white p-4">
        {header}
        <p className="mt-2 text-sm leading-relaxed text-ink">
          {isCarousel
            ? "Get a shot for every slide — where to hold your phone, what to put in the frame and how to light it — then take them with a live AI camera guide that tells you when the shot is right."
            : "Get the exact shot for this post — where to hold your phone, what to put in the frame and how to light it — then take it with a live AI camera guide that tells you when it's right."}
        </p>
        <Button className="mt-3 rounded-full" size="sm" disabled={busy || disabled} onClick={build}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {busy ? "Planning your shots…" : isCarousel ? "Plan my carousel shots" : "Plan my photo"}
        </Button>
      </section>
    );
  }

  const taken = new Set(plan.taken);
  const doneCount = plan.shots.filter((_, i) => taken.has(i)).length;
  const allDone = doneCount === plan.shots.length;
  const next = plan.shots.findIndex((_, i) => !taken.has(i));
  const single = plan.shots.length === 1;

  return (
    <section className="rounded-2xl border border-hairline bg-white p-4">
      {header}

      <div className="mt-3 grid grid-cols-2 gap-2 text-center">
        {[
          ["Goal", plan.goal],
          ["Shooting time", plan.shootTime],
        ].map(([k, val]) => (
          <div key={k} className="rounded-xl bg-paper px-2 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-secondary-text">{k}</p>
            <p className="mt-0.5 text-xs font-medium leading-snug text-ink">{val}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between text-xs text-secondary-text">
        <span>Template: <span className="font-medium text-ink">{plan.template}</span></span>
        {!single && (
          <span className={cn("font-medium", allDone ? "text-forest-700" : "text-ink")}>
            {allDone ? "All slides taken ✓" : `${doneCount} of ${plan.shots.length} taken`}
          </span>
        )}
      </div>

      <Button className="mt-3 w-full rounded-full" size="sm" onClick={() => void openCamera(Math.max(0, next))}>
        <Camera className="size-4" />
        {allDone
          ? "Reshoot with the camera guide"
          : single
            ? "Take it with the AI camera guide"
            : doneCount === 0
              ? "Start shooting with the AI camera guide"
              : `Shoot slide ${next + 1} with the camera guide`}
      </Button>

      {cameraShot !== null && (
        <GuidedCamera post={post} plan={plan} startShot={cameraShot} onClose={() => setCameraShot(null)} />
      )}

      <ol className="mt-3 space-y-3">
        {plan.shots.map((s, i) => {
          const framing = toFraming(s.framing);
          const isDone = taken.has(i);
          return (
            <li
              key={i}
              className={cn("rounded-xl border border-hairline p-3 transition-colors", isDone ? "bg-sage/60" : "bg-white")}
            >
              <div className="flex gap-3">
                <ShootTile framing={framing} onClick={() => void openCamera(i)} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        {single ? s.label : `${shotName(plan, i)} · ${s.label}`}
                      </p>
                      {s.label.toLowerCase() !== FRAMING_META[framing].label.toLowerCase() && (
                        <p className="mt-0.5 text-xs text-secondary-text">{FRAMING_META[framing].label}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-pressed={isDone}
                      aria-label={isDone ? `Unmark ${shotName(plan, i).toLowerCase()} as taken` : `Mark ${shotName(plan, i).toLowerCase()} as taken`}
                      onClick={() =>
                        toggle({ postId: post._id, shot: i, taken: !isDone }).catch((e) => toast.error(errorMessage(e)))
                      }
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                        isDone
                          ? "border-ink bg-ink text-white"
                          : "border-hairline bg-white text-secondary-text hover:border-ink hover:text-ink",
                      )}
                    >
                      <Check className="size-3" />
                      {isDone ? "Taken" : "Taken?"}
                    </button>
                  </div>
                  <dl className="mt-2 space-y-1.5 text-sm leading-snug text-ink">
                    <div>
                      <dt className="text-[10px] font-semibold uppercase tracking-wider text-secondary-text">Phone</dt>
                      <dd>{s.camera}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-semibold uppercase tracking-wider text-secondary-text">In the frame</dt>
                      <dd>{s.subject}</dd>
                    </div>
                    <div>
                      <dt className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-secondary-text">
                        <Paintbrush className="size-3" /> Styling
                      </dt>
                      <dd>{s.styling}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
