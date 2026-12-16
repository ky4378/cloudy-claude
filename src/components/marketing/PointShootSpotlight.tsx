import { FadeUp } from "@/components/marketing/FadeUp";
import { Eyebrow } from "@/components/marketing/SectionHeading";
import { cn } from "@/lib/utils";
import { ArrowLeft, Check, Download, ZoomIn, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * Landing-page spotlight for the Point & Shoot AI photo guide: copy on one
 * side, an animated phone on the other that walks through a coached shot
 * (move left → get closer → perfect).
 */

const POINTS = [
  "The exact shot for every Photo Post and Carousel slide: where to hold your phone, what goes in the frame, how to light it.",
  "Live AI framing tips while you point, plus a tilt check that keeps flat lays flat and shots straight.",
  "Takes the photo in Instagram's 4:5 feed size and saves it straight to your camera roll.",
];

const STEPS: { icon: LucideIcon; tip: string; x: number; scale: number; ready: boolean }[] = [
  { icon: ArrowLeft, tip: "Move your phone a little left", x: -26, scale: 0.92, ready: false },
  { icon: ZoomIn, tip: "Get a bit closer", x: 0, scale: 0.68, ready: false },
  { icon: Check, tip: "Perfect — take it!", x: 0, scale: 1, ready: true },
];

function CoachedPhone() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setStep((s) => (s + 1) % STEPS.length), step === STEPS.length - 1 ? 2600 : 1800);
    return () => window.clearInterval(t);
  }, [step]);
  const s = STEPS[step];
  const Icon = s.icon;

  return (
    <div className="mx-auto w-full max-w-[300px]" aria-hidden>
      <div className="rounded-[2.6rem] bg-ink p-3 shadow-[0_40px_80px_-40px_rgba(23,23,23,0.55)]">
        <div className="overflow-hidden rounded-[2rem] bg-black px-3 pb-5 pt-4 text-white">
          <p className="text-center text-[11px] font-semibold">Slide 1 of 4 · The Cover</p>
          <p className="text-center text-[9px] text-white/55">Flat lay</p>

          {/* 4:5 viewfinder */}
          <div className="relative mt-3 aspect-[4/5] overflow-hidden rounded-xl bg-[radial-gradient(circle_at_30%_20%,#a47b5a,#6b4a33_70%)]">
            {/* thirds grid */}
            <div className="absolute inset-0 grid grid-cols-3 grid-rows-3">
              {Array.from({ length: 9 }).map((_, i) => (
                <div key={i} className="border-[0.5px] border-white/15" />
              ))}
            </div>
            {/* the "latte", seen from above */}
            <div
              className="absolute left-1/2 top-1/2 aspect-square w-[58%] transition-transform duration-700 ease-out"
              style={{ transform: `translate(calc(-50% + ${s.x}%), -50%) scale(${s.scale})` }}
            >
              <div className="absolute inset-0 rounded-full bg-[#f4ece1] shadow-[0_12px_30px_-10px_rgba(0,0,0,0.6)]" />
              <div className="absolute inset-[16%] rounded-full bg-[#b07a4f]" />
              <div className="absolute inset-[34%] rounded-full bg-[#f1dcc3]/90 blur-[1px]" />
              <div className="absolute -right-[22%] top-[38%] h-[24%] w-[30%] rounded-full border-[6px] border-[#f4ece1]" />
            </div>
            {/* framing guide */}
            <div
              className={cn(
                "absolute left-1/2 top-1/2 aspect-square w-[66%] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-colors duration-300",
                s.ready ? "border-solid border-[#7ee2a8]" : "border-dashed border-white/75",
              )}
            />
            {/* coach pill */}
            <div className="absolute inset-x-0 bottom-3 flex justify-center px-3">
              <div
                key={step}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold shadow-lg animate-in fade-in zoom-in-95 duration-300",
                  s.ready ? "bg-[#7ee2a8] text-black" : "bg-black/75 text-white",
                )}
              >
                <Icon className="size-3.5" />
                {s.tip}
              </div>
            </div>
          </div>

          {/* shutter row */}
          <div className="mt-4 flex items-center justify-between px-2">
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9px] font-semibold text-white/75">3s timer</span>
            <span
              className={cn(
                "grid size-12 place-items-center rounded-full border-[3px] transition-colors duration-300",
                s.ready ? "border-[#7ee2a8]" : "border-white",
              )}
            >
              <span className="size-9 rounded-full bg-white" />
            </span>
            <span className="text-[9px] text-white/55">AI coach on</span>
          </div>
        </div>
      </div>
      <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-secondary-text">
        <Download className="size-3.5" /> Saves 1080 × 1350 to your camera roll
      </p>
    </div>
  );
}

export function PointShootSpotlight() {
  return (
    <section id="photo-guide" className="scroll-mt-24 py-24 md:py-32">
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 lg:grid-cols-2">
        <FadeUp>
          <Eyebrow className="mb-4">New · Point &amp; Shoot photo guide</Eyebrow>
          <h2 className="font-serif text-3xl font-medium leading-[1.1] tracking-tight text-ink md:text-5xl">
            Not a photographer? Your camera will coach you.
          </h2>
          <p className="mt-5 text-base leading-relaxed text-secondary-text md:text-lg">
            Cloudy doesn't just tell you what to post. Open the AI camera guide on your phone and it
            watches the shot with you — move left, get closer, find more light — then tells you the
            moment it's right.
          </p>
          <ul className="mt-8 space-y-3">
            {POINTS.map((p) => (
              <li key={p} className="flex items-start gap-3 text-sm leading-relaxed text-ink md:text-base">
                <span className="mt-1 flex size-5 shrink-0 items-center justify-center rounded-full bg-sage">
                  <Check className="size-3 text-forest-700" />
                </span>
                {p}
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-secondary-text">Included in every plan.</p>
        </FadeUp>
        <FadeUp delay={0.1}>
          <CoachedPhone />
        </FadeUp>
      </div>
    </section>
  );
}
