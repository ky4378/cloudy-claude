import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { FRAMING_META, PHOTO_ASPECT, toFraming, type Framing } from "@/convex/lib/photoPlan";
import { cn } from "@/lib/utils";
import { useAction, useMutation } from "convex/react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Check,
  ChevronsDown,
  ChevronsUp,
  Download,
  Loader2,
  RefreshCcw,
  RotateCcw,
  ScanSearch,
  SwitchCamera,
  Sun,
  Timer,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { errorMessage, type Post } from "./useAppData";

type PhotoPlan = NonNullable<Post["photoPlan"]>;
type Move =
  | "left" | "right" | "up" | "down" | "closer" | "back"
  | "tilt_up" | "tilt_down" | "light" | "hold" | "find";

interface Guidance {
  move: Move;
  tip: string;
  ready: boolean;
}

const MOVE_ICON: Record<Move, ComponentType<{ className?: string }>> = {
  left: ArrowLeft,
  right: ArrowRight,
  up: ArrowUp,
  down: ArrowDown,
  closer: ZoomIn,
  back: ZoomOut,
  tilt_up: ChevronsUp,
  tilt_down: ChevronsDown,
  light: Sun,
  hold: Check,
  find: ScanSearch,
};

// ---------------------------------------------------------------------------
// Motion sensors — permission must be asked from a tap (iOS), so callers run
// this in their click handler before opening the camera.
// ---------------------------------------------------------------------------

export async function requestMotionPermission(): Promise<void> {
  const DME = (window as unknown as {
    DeviceMotionEvent?: { requestPermission?: () => Promise<string> };
  }).DeviceMotionEvent;
  try {
    await DME?.requestPermission?.();
  } catch {
    /* denied or unsupported — the camera still works without tilt tips */
  }
}

interface Tilt {
  /** 0° = phone lying flat, 90° = phone upright. */
  fromFlat: number;
  /** Sideways lean when upright, 0° = level. */
  roll: number;
}

function sensorHint(framing: Framing, t: Tilt | null): Guidance | null {
  if (!t) return null;
  if (framing === "overhead") {
    if (t.fromFlat > 18) return { move: "tilt_down", tip: "Hold your phone flat, pointing straight down", ready: false };
    return null;
  }
  if (framing === "medium" || framing === "wide" || framing === "selfie" || framing === "closeup") {
    if (framing !== "closeup" && t.fromFlat < 45) return { move: "tilt_up", tip: "Hold your phone upright", ready: false };
    if (t.fromFlat > 45 && t.roll > 6) return { move: "hold", tip: "Straighten your phone — it's leaning", ready: false };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Framing guide drawn over the live view (not saved into the photo).
// ---------------------------------------------------------------------------

function FramingGuide({ framing, ready }: { framing: Framing; ready: boolean }) {
  const stroke = ready ? "#7ee2a8" : "rgba(255,255,255,0.75)";
  const common = { fill: "none", stroke, strokeWidth: 0.7, strokeDasharray: ready ? undefined : "3 2" };
  const thirds = (
    <g stroke="rgba(255,255,255,0.22)" strokeWidth={0.35}>
      <path d="M26.67 0 V100 M53.33 0 V100 M0 33.33 H80 M0 66.67 H80" />
    </g>
  );
  let shape: React.ReactNode = null;
  switch (framing) {
    case "closeup":
      shape = <rect x="10" y="14" width="60" height="70" rx="8" {...common} />;
      break;
    case "overhead":
      shape = <circle cx="40" cy="50" r="28" {...common} />;
      break;
    case "medium":
      shape = <path d="M40 18 a11 11 0 1 1 0.01 0 M13 100 v-26 a27 21 0 0 1 54 0 v26" {...common} />;
      break;
    case "selfie":
      shape = <ellipse cx="40" cy="44" rx="20" ry="26" {...common} />;
      break;
    case "wide":
      shape = <path d="M4 68 H76" {...common} />;
      break;
    case "pov":
      shape = <rect x="22" y="22" width="36" height="46" rx="5" {...common} />;
      break;
  }
  return (
    <svg viewBox="0 0 80 100" className="pointer-events-none absolute inset-0 size-full">
      {thirds}
      {shape}
    </svg>
  );
}

// ---------------------------------------------------------------------------

/** The 4:5 region of the camera frame that the preview shows (object-cover, centred). */
function cropRect(vw: number, vh: number) {
  const target = PHOTO_ASPECT;
  if (vw / vh > target) {
    const w = Math.round(vh * target);
    return { sx: Math.round((vw - w) / 2), sy: 0, sw: w, sh: vh };
  }
  const h = Math.round(vw / target);
  return { sx: 0, sy: Math.round((vh - h) / 2), sw: vw, sh: h };
}

type Phase = "starting" | "live" | "countdown" | "review" | "error";

interface Result {
  file: File;
  url: string;
}

export function GuidedCamera({
  post,
  plan,
  startShot,
  onClose,
}: {
  post: Post;
  plan: PhotoPlan;
  startShot: number;
  onClose: () => void;
}) {
  const startSession = useAction(api.cameraCoach.startSession);
  const checkFrame = useAction(api.cameraCoach.checkFrame);
  const toggleTaken = useMutation(api.businesses.toggleShotTaken);

  const [shotIdx, setShotIdx] = useState(startShot);
  const shot = plan.shots[shotIdx];
  const framing = toFraming(shot.framing);
  const single = plan.shots.length === 1;
  const shotTitle = single ? shot.label : `Slide ${shotIdx + 1} of ${plan.shots.length} · ${shot.label}`;

  const [facing, setFacing] = useState<"environment" | "user">(framing === "selfie" ? "user" : "environment");
  const [phase, setPhase] = useState<Phase>("starting");
  const [error, setError] = useState("");
  const [timerOn, setTimerOn] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [saving, setSaving] = useState(false);
  const [showBrief, setShowBrief] = useState(true);

  const [coach, setCoach] = useState<"connecting" | "on" | "off" | "paused">("connecting");
  const [guidance, setGuidance] = useState<Guidance | null>(null);
  const [tilt, setTilt] = useState<Tilt | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef<Id<"cameraSessions"> | null>(null);
  const mirrored = facing === "user";

  // ── Camera stream ────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    setPhase("starting");
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: "NotSupported" });
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) {
          v.srcObject = stream;
          await v.play().catch(() => {});
        }
        setPhase("live");
      } catch (e) {
        if (cancelled) return;
        const name = (e as { name?: string }).name;
        setError(
          name === "NotAllowedError"
            ? "Camera access is blocked. Allow camera access for this site in your browser settings, then try again."
            : name === "NotFoundError" || name === "OverconstrainedError"
              ? "No camera found. Open Cloudy on your phone to film with the guide."
              : name === "NotSupported"
                ? "This browser can't open the camera. Try Safari on iPhone or Chrome on Android."
                : "Couldn't start the camera. Close other apps using it and try again.",
        );
        setPhase("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [facing]);

  // Release the camera when the overlay closes.
  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  // Lock page scroll behind the overlay.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // ── Coach session (1 credit per post, reused for 15 min) ─────────────
  const openSession = useCallback(async () => {
    setCoach("connecting");
    try {
      const s = await startSession({ postId: post._id });
      sessionRef.current = s.sessionId;
      setCoach(s.aiEnabled ? "on" : "off");
    } catch (e) {
      sessionRef.current = null;
      setCoach("paused");
      toast.error(errorMessage(e));
    }
  }, [post._id, startSession]);

  useEffect(() => {
    void openSession();
  }, [openSession]);

  // ── Motion sensors ───────────────────────────────────────────────────
  useEffect(() => {
    let last = 0;
    const onMotion = (e: DeviceMotionEvent) => {
      const g = e.accelerationIncludingGravity;
      if (!g || g.x == null || g.y == null || g.z == null) return;
      const now = performance.now();
      if (now - last < 120) return;
      last = now;
      const mag = Math.hypot(g.x, g.y, g.z) || 1;
      const fromFlat = (Math.acos(Math.min(1, Math.abs(g.z) / mag)) * 180) / Math.PI;
      const roll = Math.abs((Math.atan2(g.x, Math.abs(g.y)) * 180) / Math.PI);
      setTilt({ fromFlat, roll });
    };
    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, []);

  // ── Frame grabbing ───────────────────────────────────────────────────
  const drawFrame = useCallback(
    (canvas: HTMLCanvasElement, maxW: number) => {
      const v = videoRef.current;
      if (!v || !v.videoWidth) return false;
      const { sx, sy, sw, sh } = cropRect(v.videoWidth, v.videoHeight);
      const w = Math.min(maxW, sw);
      const h = Math.round((w * sh) / sw);
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;
      ctx.save();
      if (mirrored) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(v, sx, sy, sw, sh, 0, 0, w, h);
      ctx.restore();
      return true;
    },
    [mirrored],
  );

  // ── AI framing loop ──────────────────────────────────────────────────
  useEffect(() => {
    setGuidance(null);
  }, [shotIdx, facing]);

  useEffect(() => {
    if (phase !== "live" || coach !== "on") return;
    let cancelled = false;
    const small = document.createElement("canvas");
    (async () => {
      while (!cancelled) {
        await new Promise((r) => setTimeout(r, 1500));
        if (cancelled || document.hidden || !sessionRef.current) continue;
        if (!drawFrame(small, 320)) continue;
        const image = small.toDataURL("image/jpeg", 0.6).split(",")[1] ?? "";
        try {
          const res = await checkFrame({
            sessionId: sessionRef.current,
            shot: shotIdx,
            image,
            camera: mirrored ? "front" : "rear",
          });
          if (cancelled) return;
          if (res.status === "ok") setGuidance({ move: res.move, tip: res.tip, ready: res.ready });
          else if (res.status === "expired") {
            sessionRef.current = null;
            setCoach("paused");
            return;
          } else if (res.status === "off") {
            setCoach("off");
            return;
          }
        } catch {
          /* network blip — try again next tick */
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [phase, coach, shotIdx, mirrored, drawFrame, checkFrame]);

  // ── Capture ──────────────────────────────────────────────────────────
  const slug = post.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32);
  const fileName = single ? `cloudy-${slug}.jpg` : `cloudy-${slug}-slide${shotIdx + 1}.jpg`;

  const takePhoto = () => {
    const canvas = document.createElement("canvas");
    if (!drawFrame(canvas, 2160)) return setPhase("live");
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setPhase("live");
          return toast.error("Couldn't take the photo");
        }
        const file = new File([blob], fileName, { type: "image/jpeg" });
        setResult({ file, url: URL.createObjectURL(file) });
        setPhase("review");
      },
      "image/jpeg",
      0.92,
    );
  };

  const shoot = async () => {
    if (phase !== "live") return;
    if (timerOn) {
      // 3-2-1 so the owner can prop the phone or get both hands in the shot.
      setPhase("countdown");
      for (let n = 3; n > 0; n--) {
        setCountdown(n);
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    takePhoto();
  };

  const retake = () => {
    if (result) URL.revokeObjectURL(result.url);
    setResult(null);
    setPhase("live");
  };

  const save = async () => {
    if (!result || saving) return;
    setSaving(true);
    try {
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      let saved = false;
      if (nav.canShare?.({ files: [result.file] })) {
        try {
          await nav.share({ files: [result.file] });
          saved = true;
        } catch (e) {
          if ((e as { name?: string }).name === "AbortError") return;
        }
      }
      if (!saved) {
        const a = document.createElement("a");
        a.href = result.url;
        a.download = result.file.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        saved = true;
      }
      if (!plan.taken.includes(shotIdx)) {
        await toggleTaken({ postId: post._id, shot: shotIdx, taken: true }).catch(() => {});
      }
      toast.success(single ? "Photo saved" : `Slide ${shotIdx + 1} saved`);
    } finally {
      setSaving(false);
    }
  };

  const goToShot = (i: number) => {
    if (result) URL.revokeObjectURL(result.url);
    setResult(null);
    setShotIdx(i);
    setShowBrief(true);
    const f = toFraming(plan.shots[i].framing);
    setFacing(f === "selfie" ? "user" : "environment");
    setPhase("live");
  };

  // Collapse the brief after a few seconds so the frame is clear.
  useEffect(() => {
    if (!showBrief) return;
    const t = window.setTimeout(() => setShowBrief(false), 6000);
    return () => window.clearTimeout(t);
  }, [showBrief, shotIdx]);

  // ── Guidance shown to the owner ──────────────────────────────────────
  const fromSensors = sensorHint(framing, tilt);
  const shown: Guidance | null =
    fromSensors ??
    guidance ??
    (coach === "off" || coach === "paused"
      ? { move: "find", tip: `${FRAMING_META[framing].hint}`, ready: false }
      : { move: "find", tip: "Point at the shot — checking…", ready: false });
  const ready = !fromSensors && !!guidance?.ready;
  const MoveIcon = MOVE_ICON[shown.move];
  const hasNext = shotIdx < plan.shots.length - 1;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex flex-col bg-black text-white" role="dialog" aria-label="Guided camera">
      {/* Top bar */}
      <div className="flex items-center gap-2 px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button type="button" aria-label="Close camera" onClick={onClose} className="grid size-9 place-items-center rounded-full bg-white/10">
          <X className="size-5" />
        </button>
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setShowBrief((s) => !s)}>
          <p className="truncate text-sm font-semibold">{shotTitle}</p>
          <p className="truncate text-xs text-white/60">{FRAMING_META[framing].label} · tap for brief</p>
        </button>
        <button
          type="button"
          aria-label="Switch camera"
          disabled={phase === "countdown"}
          onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))}
          className="grid size-9 place-items-center rounded-full bg-white/10 disabled:opacity-40"
        >
          <SwitchCamera className="size-5" />
        </button>
      </div>

      {/* Viewfinder — exactly the 4:5 frame that gets saved */}
      <div className="relative min-h-0 flex-1 [container-type:size]">
        <div className="absolute left-1/2 top-1/2 aspect-[4/5] w-[min(100cqw,calc(100cqh*4/5))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl bg-neutral-900">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={cn("size-full object-cover", mirrored && "-scale-x-100", phase === "review" && "invisible")}
          />

          {phase === "review" && result && (
            <img src={result.url} alt="Your shot" className="absolute inset-0 size-full object-cover" />
          )}

          {(phase === "live" || phase === "countdown") && <FramingGuide framing={framing} ready={ready} />}

          {/* Brief */}
          {showBrief && phase !== "review" && (
            <button
              type="button"
              onClick={() => setShowBrief(false)}
              className="absolute inset-x-3 top-3 rounded-xl bg-black/70 p-3 text-left text-[13px] leading-snug backdrop-blur"
            >
              <p className="text-[10px] font-semibold uppercase tracking-wider text-white/60">Phone</p>
              <p>{shot.camera}</p>
              <p className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-white/60">In the frame</p>
              <p>{shot.subject}</p>
              <p className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-white/60">Styling</p>
              <p>{shot.styling}</p>
            </button>
          )}

          {/* Live coaching */}
          {phase === "live" && (
            <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-4">
              <div
                aria-live="polite"
                className={cn(
                  "flex max-w-full items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold shadow-lg backdrop-blur transition-colors",
                  ready ? "bg-[#7ee2a8] text-black" : "bg-black/70 text-white",
                )}
              >
                <MoveIcon className="size-5 shrink-0" />
                <span className="truncate">{ready ? "Perfect — take it!" : shown.tip}</span>
              </div>
            </div>
          )}

          {phase === "countdown" && (
            <div className="absolute inset-0 grid place-items-center bg-black/30 text-7xl font-bold">{countdown}</div>
          )}
          {phase === "starting" && (
            <div className="absolute inset-0 grid place-items-center">
              <Loader2 className="size-8 animate-spin text-white/70" />
            </div>
          )}
          {phase === "error" && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center">
              <div>
                <Camera className="mx-auto size-8 text-white/60" />
                <p className="mt-3 text-sm leading-relaxed">{error}</p>
                <button type="button" onClick={onClose} className="mt-4 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black">
                  Back to photo plan
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom controls */}
      <div className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        {phase === "review" ? (
          <div className="mx-auto flex max-w-sm flex-col gap-2">
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="flex h-12 items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-black disabled:opacity-60"
            >
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              Save to camera roll
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={retake} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-semibold">
                <RotateCcw className="size-4" /> Retake
              </button>
              {hasNext ? (
                <button type="button" onClick={() => goToShot(shotIdx + 1)} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-semibold">
                  Next slide <ArrowRight className="size-4" />
                </button>
              ) : (
                <button type="button" onClick={onClose} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-semibold">
                  <Check className="size-4" /> Done
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-sm items-center justify-between">
            <div className="flex w-24">
              <button
                type="button"
                aria-pressed={timerOn}
                disabled={phase !== "live"}
                onClick={() => setTimerOn((t) => !t)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
                  timerOn ? "bg-white text-black" : "bg-white/10 text-white/80",
                )}
              >
                <Timer className="size-3.5" />
                {timerOn ? "3s timer" : "Timer off"}
              </button>
            </div>
            <button
              type="button"
              aria-label="Take photo"
              disabled={phase !== "live"}
              onClick={() => void shoot()}
              className={cn(
                "grid size-[72px] place-items-center rounded-full border-4 transition-colors disabled:opacity-50",
                ready ? "border-[#7ee2a8]" : "border-white",
              )}
            >
              <span className="block size-14 rounded-full bg-white" />
            </button>
            <div className="flex w-24 justify-end">
              {coach === "paused" ? (
                <button type="button" onClick={openSession} className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold">
                  <RefreshCcw className="size-3.5" /> Resume AI
                </button>
              ) : (
                <span className="text-right text-[11px] leading-tight text-white/50">
                  {coach === "on" ? "AI coach on" : coach === "connecting" ? "Starting AI…" : "Tilt guide only"}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
