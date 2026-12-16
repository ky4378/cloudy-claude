import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { FRAMING_META, toFraming, type Framing } from "@/convex/lib/shotList";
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
  Video,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { errorMessage, type Post } from "./useAppData";

type ShotList = NonNullable<Post["shotList"]>;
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
  if (framing === "medium" || framing === "wide" || framing === "selfie") {
    if (t.fromFlat < 45) return { move: "tilt_up", tip: "Hold your phone upright", ready: false };
    if (t.roll > 6) return { move: "hold", tip: "Straighten your phone — it's leaning", ready: false };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Framing guide drawn over the live view (not saved into the photo).
// ---------------------------------------------------------------------------

function FramingGuide({ framing, ready }: { framing: Framing; ready: boolean }) {
  const stroke = ready ? "#7ee2a8" : "rgba(255,255,255,0.75)";
  const common = { fill: "none", stroke, strokeWidth: 0.8, strokeDasharray: ready ? undefined : "3 2" };
  const thirds = (
    <g stroke="rgba(255,255,255,0.22)" strokeWidth={0.4}>
      <path d="M30 0 V160 M60 0 V160 M0 53.3 H90 M0 106.6 H90" />
    </g>
  );
  let shape: React.ReactNode = null;
  switch (framing) {
    case "closeup":
      shape = <rect x="12" y="42" width="66" height="76" rx="8" {...common} />;
      break;
    case "overhead":
      shape = <circle cx="45" cy="82" r="32" {...common} />;
      break;
    case "medium":
      shape = <path d="M45 38 a12 12 0 1 1 0.01 0 M18 150 v-30 a27 22 0 0 1 54 0 v30" {...common} />;
      break;
    case "selfie":
      shape = <ellipse cx="45" cy="70" rx="24" ry="31" {...common} />;
      break;
    case "wide":
      shape = <path d="M4 112 H86" {...common} />;
      break;
    case "pov":
      shape = <rect x="22" y="50" width="46" height="56" rx="5" {...common} />;
      break;
  }
  return (
    <svg viewBox="0 0 90 160" className="pointer-events-none absolute inset-0 size-full">
      {thirds}
      {shape}
    </svg>
  );
}

// ---------------------------------------------------------------------------

const parseSec = (s: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

const clipSeconds = (c: ShotList["clips"][number]) => {
  const a = parseSec(c.start);
  const b = parseSec(c.end);
  return a !== null && b !== null && b > a ? Math.min(15, b - a) : 3;
};

const pickMime = () => {
  if (typeof MediaRecorder === "undefined") return null;
  for (const m of ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"]) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return "";
};

/** The 9:16 region of the camera frame that the preview shows (object-cover, centred). */
function cropRect(vw: number, vh: number) {
  const target = 9 / 16;
  if (vw / vh > target) {
    const w = Math.round(vh * target);
    return { sx: Math.round((vw - w) / 2), sy: 0, sw: w, sh: vh };
  }
  const h = Math.round(vw / target);
  return { sx: 0, sy: Math.round((vh - h) / 2), sw: vw, sh: h };
}

type Phase = "starting" | "live" | "countdown" | "recording" | "review" | "error";

interface Result {
  file: File;
  url: string;
  kind: "photo" | "video";
}

export function GuidedCamera({
  post,
  shotList,
  startClip,
  onClose,
}: {
  post: Post;
  shotList: ShotList;
  startClip: number;
  onClose: () => void;
}) {
  const startSession = useAction(api.cameraCoach.startSession);
  const checkFrame = useAction(api.cameraCoach.checkFrame);
  const toggleFilmed = useMutation(api.businesses.toggleClipFilmed);

  const [clipIdx, setClipIdx] = useState(startClip);
  const clip = shotList.clips[clipIdx];
  const framing = toFraming(clip.framing);

  const [facing, setFacing] = useState<"environment" | "user">(framing === "selfie" ? "user" : "environment");
  const [phase, setPhase] = useState<Phase>("starting");
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"photo" | "clip">("photo");
  const [countdown, setCountdown] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [saving, setSaving] = useState(false);
  const [showBrief, setShowBrief] = useState(true);

  const [coach, setCoach] = useState<"connecting" | "on" | "off" | "paused">("connecting");
  const [guidance, setGuidance] = useState<Guidance | null>(null);
  const [tilt, setTilt] = useState<Tilt | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<MediaStreamTrack | null>(null);
  const sessionRef = useRef<Id<"cameraSessions"> | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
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

  // Release the camera + mic when the overlay closes.
  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      audioRef.current?.stop();
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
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
  }, [clipIdx, facing]);

  useEffect(() => {
    if (phase !== "live" || coach !== "on") return;
    let cancelled = false;
    const small = document.createElement("canvas");
    (async () => {
      while (!cancelled) {
        await new Promise((r) => setTimeout(r, 1500));
        if (cancelled || document.hidden || !sessionRef.current) continue;
        if (!drawFrame(small, 288)) continue;
        const image = small.toDataURL("image/jpeg", 0.6).split(",")[1] ?? "";
        try {
          const res = await checkFrame({
            sessionId: sessionRef.current,
            clip: clipIdx,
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
  }, [phase, coach, clipIdx, mirrored, drawFrame, checkFrame]);

  // ── Capture ──────────────────────────────────────────────────────────
  const baseName = `cloudy-${post.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32)}-clip${clipIdx + 1}`;

  const takePhoto = () => {
    const canvas = document.createElement("canvas");
    if (!drawFrame(canvas, 2160)) return;
    canvas.toBlob(
      (blob) => {
        if (!blob) return toast.error("Couldn't take the photo");
        const file = new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
        setResult({ file, url: URL.createObjectURL(file), kind: "photo" });
        setPhase("review");
      },
      "image/jpeg",
      0.92,
    );
  };

  const recordClip = async () => {
    const mime = pickMime();
    const canvas = document.createElement("canvas") as HTMLCanvasElement & {
      captureStream?: (fps?: number) => MediaStream;
    };
    if (mime === null || !canvas.captureStream) {
      toast.error("This browser can't record video — use Photo mode, or your phone's camera app.");
      return;
    }
    if (!audioRef.current) {
      try {
        const a = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioRef.current = a.getAudioTracks()[0] ?? null;
      } catch {
        /* no mic — record silent (Reels usually get music anyway) */
      }
    }
    // 3-2-1 so the owner can get both hands back on the shot.
    setPhase("countdown");
    for (let n = 3; n > 0; n--) {
      setCountdown(n);
      await new Promise((r) => setTimeout(r, 1000));
    }
    drawFrame(canvas, 1080);
    const stream = canvas.captureStream(30);
    if (audioRef.current) stream.addTrack(audioRef.current);
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    recorderRef.current = rec;
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    let raf = 0;
    const tick = () => {
      drawFrame(canvas, 1080);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const secs = clipSeconds(clip);
    const started = performance.now();
    const timer = window.setInterval(() => setElapsed((performance.now() - started) / 1000), 100);
    rec.onstop = () => {
      cancelAnimationFrame(raf);
      window.clearInterval(timer);
      setElapsed(0);
      const type = rec.mimeType || mime || "video/webm";
      const ext = type.includes("mp4") ? "mp4" : "webm";
      const file = new File([new Blob(chunks, { type })], `${baseName}.${ext}`, { type });
      setResult({ file, url: URL.createObjectURL(file), kind: "video" });
      setPhase("review");
    };
    rec.start(250);
    setPhase("recording");
    window.setTimeout(() => rec.state === "recording" && rec.stop(), secs * 1000 + 150);
  };

  const shoot = () => {
    if (phase !== "live") return;
    if (mode === "photo") takePhoto();
    else void recordClip();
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
      if (!shotList.filmed.includes(clipIdx)) {
        await toggleFilmed({ postId: post._id, clip: clipIdx, filmed: true }).catch(() => {});
      }
      toast.success(`Clip ${clipIdx + 1} saved`);
    } finally {
      setSaving(false);
    }
  };

  const goToClip = (i: number) => {
    if (result) URL.revokeObjectURL(result.url);
    setResult(null);
    setClipIdx(i);
    setShowBrief(true);
    const f = toFraming(shotList.clips[i].framing);
    setFacing(f === "selfie" ? "user" : "environment");
    setPhase("live");
  };

  // Collapse the brief after a few seconds so the frame is clear.
  useEffect(() => {
    if (!showBrief) return;
    const t = window.setTimeout(() => setShowBrief(false), 6000);
    return () => window.clearTimeout(t);
  }, [showBrief, clipIdx]);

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
  const hasNext = clipIdx < shotList.clips.length - 1;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex flex-col bg-black text-white" role="dialog" aria-label="Guided camera">
      {/* Top bar */}
      <div className="flex items-center gap-2 px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button type="button" aria-label="Close camera" onClick={onClose} className="grid size-9 place-items-center rounded-full bg-white/10">
          <X className="size-5" />
        </button>
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setShowBrief((s) => !s)}>
          <p className="truncate text-sm font-semibold">
            Clip {clipIdx + 1} of {shotList.clips.length} · {clip.label}
          </p>
          <p className="truncate text-xs text-white/60">
            {clip.start}–{clip.end} · {FRAMING_META[framing].label} · tap for brief
          </p>
        </button>
        <button
          type="button"
          aria-label="Switch camera"
          disabled={phase === "recording" || phase === "countdown"}
          onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))}
          className="grid size-9 place-items-center rounded-full bg-white/10 disabled:opacity-40"
        >
          <SwitchCamera className="size-5" />
        </button>
      </div>

      {/* Viewfinder — exactly the 9:16 frame that gets saved */}
      <div className="relative min-h-0 flex-1 [container-type:size]">
        <div className="absolute left-1/2 top-1/2 aspect-[9/16] w-[min(100cqw,calc(100cqh*9/16))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl bg-neutral-900">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={cn("size-full object-cover", mirrored && "-scale-x-100", phase === "review" && "invisible")}
          />

          {phase === "review" && result && (
            result.kind === "photo" ? (
              <img src={result.url} alt="Your shot" className="absolute inset-0 size-full object-cover" />
            ) : (
              <video src={result.url} className="absolute inset-0 size-full object-cover" playsInline autoPlay loop controls />
            )
          )}

          {(phase === "live" || phase === "countdown" || phase === "recording") && (
            <>
              <FramingGuide framing={framing} ready={ready} />

              {/* Where the on-screen text will go — a preview, not saved */}
              {clip.onScreenText && (
                <div
                  className={cn(
                    "pointer-events-none absolute inset-x-[8%] rounded-lg bg-white/80 px-2 py-1.5 text-center text-[13px] font-semibold leading-tight text-black",
                    clip.textPlacement === "center" ? "top-1/2 -translate-y-1/2" : "top-[9%]",
                  )}
                >
                  {clip.onScreenText}
                </div>
              )}

              {/* Area Instagram's caption + buttons cover */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[18%] bg-gradient-to-t from-black/45 to-transparent" />
            </>
          )}

          {/* Brief */}
          {showBrief && phase !== "review" && (
            <button
              type="button"
              onClick={() => setShowBrief(false)}
              className="absolute inset-x-3 top-3 rounded-xl bg-black/70 p-3 text-left text-[13px] leading-snug backdrop-blur"
            >
              <p className="text-[10px] font-semibold uppercase tracking-wider text-white/60">Phone</p>
              <p>{clip.camera}</p>
              <p className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-white/60">Film this</p>
              <p>{clip.action}</p>
            </button>
          )}

          {/* Live coaching */}
          {phase === "live" && (
            <div className="pointer-events-none absolute inset-x-0 bottom-[20%] flex justify-center px-4">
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
          {phase === "recording" && (
            <div className="absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-2 rounded-full bg-red-600 px-3 py-1 text-sm font-semibold">
              <span className="size-2 animate-pulse rounded-full bg-white" />
              {elapsed.toFixed(1)}s / {clipSeconds(clip)}s
            </div>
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
                  Back to shot list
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
                <button type="button" onClick={() => goToClip(clipIdx + 1)} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-semibold">
                  Next clip <ArrowRight className="size-4" />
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
            <div className="flex w-24 flex-col gap-1 text-xs font-semibold">
              {(["photo", "clip"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={phase !== "live"}
                  onClick={() => setMode(m)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full px-2.5 py-1",
                    mode === m ? "bg-white text-black" : "text-white/70",
                  )}
                >
                  {m === "photo" ? <Camera className="size-3.5" /> : <Video className="size-3.5" />}
                  {m === "photo" ? "Photo" : `Clip ${clipSeconds(clip)}s`}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-label={mode === "photo" ? "Take photo" : "Record clip"}
              disabled={phase !== "live"}
              onClick={shoot}
              className={cn(
                "grid size-[72px] place-items-center rounded-full border-4 transition-colors disabled:opacity-50",
                ready ? "border-[#7ee2a8]" : "border-white",
              )}
            >
              <span
                className={cn(
                  "block rounded-full transition-all",
                  mode === "clip" ? "size-12 bg-red-600" : "size-14 bg-white",
                  phase === "recording" && "size-7 rounded-md",
                )}
              />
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
