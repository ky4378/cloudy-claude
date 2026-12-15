import { GeneratingScreen } from "@/components/onboarding/GeneratingScreen";
import { PilotLogo } from "@/components/pilot/BrandMark";
import { GlassBackdrop } from "@/components/pilot/GlassBackdrop";
import { CheckoutOverlay } from "@/components/pilot/CheckoutOverlay";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/convex/_generated/api";
import { PLAN_HIGHLIGHTS, PLAN_META } from "@/convex/lib/planLimits";
import { BUSINESS_TYPES, GOALS } from "@/convex/lib/strategy";
import { cn } from "@/lib/utils";
import { usePageMeta } from "@/hooks/use-page-meta";
import { useAction, useMutation, useQuery } from "convex/react";
import { TRIAL_HOURS } from "@/convex/lib/trial";
import { errorMessage } from "@/components/app/useAppData";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Loader2, Sparkles, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";

// ---------------------------------------------------------------------------
// Form model
// ---------------------------------------------------------------------------

export const TONES = ["Professional", "Luxury", "Funny", "Educational", "Friendly", "Bold"] as const;

export const FOLLOWERS = [
  { id: "under500", label: "Under 500" },
  { id: "500to2k", label: "500 – 2,000" },
  { id: "2kto10k", label: "2,000 – 10,000" },
  { id: "10kplus", label: "10,000+" },
] as const;

export const FREQUENCY = [
  { id: "daily", label: "Daily" },
  { id: "3to4x", label: "3–4× a week" },
  { id: "1to2x", label: "1–2× a week" },
  { id: "rarely", label: "Rarely / just starting" },
] as const;

export const ENGAGEMENT = [
  { id: "high", label: "Very active — comments & DMs" },
  { id: "some", label: "Some engagement" },
  { id: "low", label: "Little engagement" },
] as const;

interface FormState {
  businessName: string;
  businessType: string;
  location: string;
  website: string;
  instagram: string;
  targetCustomers: string;
  mainGoal: string;
  goals: string[];
  igFollowers: string;
  postingFrequency: string;
  engagement: string;
  products: string;
  differentiator: string;
  tone: string;
  contentLikes: string;
  contentDislikes: string;
  competitors: string;
  challenges: string;
}

const EMPTY: FormState = {
  businessName: "",
  businessType: "",
  location: "",
  website: "",
  instagram: "",
  targetCustomers: "",
  mainGoal: "",
  goals: [],
  igFollowers: "",
  postingFrequency: "",
  engagement: "",
  products: "",
  differentiator: "",
  tone: "",
  contentLikes: "",
  contentDislikes: "",
  competitors: "",
  challenges: "",
};

const DRAFT_KEY = "cloudy.onboarding.v2";

const splitList = (s: string) =>
  s
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

const STEPS = [
  { id: "business", title: "Tell us about your business", blurb: "The basics Cloudy needs to write for you." },
  { id: "audience", title: "Who are you talking to?", blurb: "Your audience and what you want marketing to do." },
  { id: "social", title: "Where is your social media today?", blurb: "This shapes how ambitious the plan should be." },
  { id: "brand", title: "What do you offer, and how should it sound?", blurb: "Your products, your edge and your tone of voice." },
  { id: "content", title: "What content do you want?", blurb: "So Cloudy makes more of what you love and none of what you don't." },
  { id: "review", title: "Here's what Cloudy knows about you", blurb: "Check the details, then generate your plan." },
] as const;

// ---------------------------------------------------------------------------
// Small UI pieces
// ---------------------------------------------------------------------------

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full px-4 py-2 text-sm font-medium transition-colors",
        active
          ? "bg-primary text-primary-foreground"
          : "border border-hairline bg-white text-ink hover:border-forest-300",
      )}
    >
      {children}
    </button>
  );
}

function Field({
  label,
  hint,
  hintAbove,
  optional,
  recommended,
  children,
}: {
  label: string;
  hint?: string;
  hintAbove?: boolean;
  optional?: boolean;
  recommended?: boolean;
  children: React.ReactNode;
}) {
  const hintEl = hint ? <p className="text-xs text-secondary-text">{hint}</p> : null;
  return (
    <div className="space-y-2">
      <Label className="text-sm font-medium text-ink">
        {label}
        {recommended && <span className="ml-1.5 text-xs font-normal text-secondary-text">Recommended for better results</span>}
        {optional && <span className="ml-1.5 text-xs font-normal text-secondary-text">Optional</span>}
      </Label>
      {hintAbove && hintEl}
      {children}
      {!hintAbove && hintEl}
    </div>
  );
}

const inputClass = "h-11 rounded-xl border-hairline bg-white";
const areaClass = "min-h-24 rounded-xl border-hairline bg-white";

function Summary({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-hairline py-3 last:border-0 sm:flex-row sm:gap-6">
      <p className="w-44 shrink-0 text-xs font-semibold uppercase tracking-wider text-secondary-text">{label}</p>
      <p className="text-sm text-ink">{value || <span className="text-secondary-text">—</span>}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Menu upload component
// ---------------------------------------------------------------------------

interface MenuUploadFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}

function MenuUploadField({ value, onChange, placeholder }: MenuUploadFieldProps) {
  const analyzeMenu = useAction(api.ai.analyzeMenuForProducts);
  const [analyzing, setAnalyzing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragCounterRef = useRef(0);

  const handleAnalyzeText = async () => {
    if (!value.trim()) {
      toast.error("Paste your menu text first");
      return;
    }

    setAnalyzing(true);
    try {
      const result = await analyzeMenu({ menuText: value });
      if (result.products.length > 0) {
        const extractedText = result.products.join("\n");
        onChange(extractedText);
        toast.success(`✨ AI extracted ${result.products.length} products!`);
      } else {
        toast.error("Couldn't extract products. Make sure you pasted menu content.");
      }
    } catch (err) {
      toast.error("Analysis failed. Try refining your menu text.");
      console.error(err);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file");
      return;
    }

    setAnalyzing(true);
    try {
      const reader = new FileReader();
      reader.onerror = () => {
        toast.error("Failed to read image file");
        setAnalyzing(false);
      };
      reader.onload = async (e) => {
        try {
          const dataUrl = e.target?.result as string;
          if (!dataUrl) {
            toast.error("Failed to read image");
            setAnalyzing(false);
            return;
          }

          const base64 = dataUrl.split(",")[1];
          if (!base64) {
            toast.error("Invalid image format");
            setAnalyzing(false);
            return;
          }

          console.log("Sending image to API, base64 length:", base64.length);
          const result = await analyzeMenu({ imageBase64: base64 });

          if (result.products && result.products.length > 0) {
            const extractedText = result.products.join("\n");
            const currentValue = value.trim();
            const newValue = currentValue
              ? `${currentValue}\n${extractedText}`
              : extractedText;
            onChange(newValue);
            toast.success(`✨ AI extracted ${result.products.length} products from your menu! 📸`);
          } else {
            toast.error("No products found in the image. Please make sure it's a clear menu photo.");
          }
        } catch (err) {
          const errorMsg = err instanceof Error ? err.message : String(err);
          console.error("Menu analysis error:", errorMsg);
          toast.error(`Analysis failed: ${errorMsg}`);
        } finally {
          setAnalyzing(false);
        }
      };
      reader.readAsDataURL(file);
    } catch (err) {
      toast.error("Failed to process image. Try uploading a clearer photo.");
      console.error(err);
      setAnalyzing(false);
    }
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current++;
    if (e.dataTransfer.items?.length) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current--;
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    dragCounterRef.current = 0;

    const files = e.dataTransfer.files;
    if (files?.length > 0) {
      const file = files[0];
      if (file.type.startsWith("image/")) {
        handleFileUpload(file);
      } else {
        toast.error("Please drop an image file");
      }
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          className={`flex-1 rounded-xl transition-colors ${
            isDragging
              ? "bg-forest-50 ring-2 ring-forest-400"
              : ""
          }`}
        >
          <Textarea
            className={`${areaClass} ${isDragging ? "bg-transparent" : ""}`}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            onDragEnter={handleDragEnter}
            onDragLeave={handleDragLeave}
            onDragOver={handleDragOver}
          />
        </div>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={handleAnalyzeText}
            disabled={analyzing || !value.trim()}
            className="flex h-20 w-20 flex-col items-center justify-center rounded-xl border-2 border-dashed border-forest-300 bg-sage transition-colors hover:border-forest-400 hover:bg-sage disabled:opacity-50"
            title="Analyze text with AI"
          >
            {analyzing ? (
              <Loader2 className="size-5 animate-spin text-forest-600" />
            ) : (
              <>
                <Sparkles className="size-5 text-forest-600" />
                <span className="text-xs font-semibold text-forest-700">Text</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={analyzing}
            className="flex h-20 w-20 flex-col items-center justify-center rounded-xl border-2 border-dashed border-forest-300 bg-sage transition-colors hover:border-forest-400 hover:bg-sage disabled:opacity-50"
            title="Upload menu photo"
          >
            {analyzing ? (
              <Loader2 className="size-5 animate-spin text-forest-600" />
            ) : (
              <>
                <Upload className="size-5 text-forest-600" />
                <span className="text-xs font-semibold text-forest-700">Photo</span>
              </>
            )}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileUpload(file);
              e.target.value = "";
            }}
            className="hidden"
          />
        </div>
      </div>
      <p className="text-xs text-secondary-text">
        Paste menu text and click Text, or upload a menu photo and click Photo for AI analysis.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function Onboarding() {
  usePageMeta("Create Your Marketing Plan | Cloudy", "Answer a few questions about your business and get a personalized 30-day marketing plan with content ideas, captions, and posting times.");
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const editing = params.get("edit") === "1";
  const saveBusiness = useAction(api.plan.saveBusiness);
  const createCheckout = useAction(api.stripe.createCheckout);
  const verifyCheckout = useAction(api.stripe.verifyCheckout);
  const myBusiness = useQuery(api.businesses.myBusiness);
  const usage = useQuery(api.billing.getUsage);
  const startTrial = useMutation(api.trial.startTrial);
  const [trialBusy, setTrialBusy] = useState(false);

  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormState>(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (raw) return { ...EMPTY, ...(JSON.parse(raw) as Partial<FormState>) };
    } catch {
      /* ignore corrupted draft */
    }
    return EMPTY;
  });
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [showPlanSelection, setShowPlanSelection] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<"starter" | "growth" | "pro" | null>(null);
  const prefilled = useRef(false);
  const submitting = useRef(false);
  const pendingFormData = useRef<any>(null);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => {
      const next = { ...f, [key]: value };
      try {
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  };

  // Handle post-payment auto-generation
  const autoGenProcessed = useRef(false);
  const checkoutSuccess = params.get("checkout") === "success";

  useEffect(() => {
    // Trigger auto-generation if user just completed payment (checkout=success) OR has a synced subscription
    if (autoGenProcessed.current || !myBusiness) {
      console.log("[AutoGen] Early exit:", { processed: autoGenProcessed.current, hasBusiness: !!myBusiness });
      return;
    }

    const hasSubscription = usage?.hasSubscription ?? false;
    // On checkout success, always regenerate. For subscription sync, only generate if no posts exist yet.
    const shouldAutoGen = myBusiness.business && (checkoutSuccess || (hasSubscription && myBusiness.posts.length === 0));

    console.log("[AutoGen] Conditions:", { checkoutSuccess, hasSubscription, hasBusiness: !!myBusiness.business, postsLength: myBusiness.posts.length, shouldAutoGen });

    if (!shouldAutoGen) return;

    const formData = myBusiness.business;
    autoGenProcessed.current = true;
    setGenerating(true);
    console.log("[AutoGen] Starting generation");

    (async () => {
      try {
        // Sync the paid subscription before generating so the plan uses the
        // purchased tier's limits and the dashboard gate opens immediately.
        const sessionId = params.get("session_id");
        if (checkoutSuccess && sessionId) {
          const verified = await verifyCheckout({ sessionId });
          if (!verified.ok) console.warn("[AutoGen] Checkout verification failed; relying on webhook/background sync");
        }
        await saveBusiness({
          businessName: formData.businessName,
          businessType: formData.businessType,
          location: formData.location,
          website: formData.website,
          instagram: formData.instagram,
          targetCustomers: formData.targetCustomers,
          mainGoal: formData.mainGoal,
          goals: formData.goals,
          igFollowers: formData.igFollowers,
          postingFrequency: formData.postingFrequency,
          engagement: formData.engagement,
          products: formData.products,
          differentiator: formData.differentiator,
          tone: formData.tone,
          brandPersonality: formData.brandPersonality,
          contentLikes: formData.contentLikes,
          contentDislikes: formData.contentDislikes,
          competitors: formData.competitors,
          challenges: formData.challenges,
          accentColor: formData.accentColor,
        });
        console.log("[AutoGen] Success, navigating to dashboard");
        navigate("/dashboard?welcome=1", { replace: true });
      } catch (e) {
        const message = e instanceof Error ? e.message : "Failed to generate your plan. Please try again.";
        console.log("[AutoGen] Error:", message, e);
        setError(message);
        toast.error(message);
        setGenerating(false);
        autoGenProcessed.current = false;
      }
    })();
  }, [checkoutSuccess, myBusiness, saveBusiness, verifyCheckout, params, navigate]);

  // Prefill from a saved business (returning users / edit mode).
  useEffect(() => {
    if (prefilled.current || !myBusiness?.business) return;
    prefilled.current = true;
    const b = myBusiness.business;
    setForm((f) => {
      if (f.businessName && !editing) return f; // keep a fresher local draft
      return {
        businessName: b.businessName,
        businessType: b.businessType,
        location: b.location,
        website: b.website ?? "",
        instagram: b.instagram ?? "",
        targetCustomers: b.targetCustomers,
        mainGoal: b.mainGoal ?? b.goals[0] ?? "",
        goals: b.goals,
        igFollowers: b.igFollowers ?? "",
        postingFrequency: b.postingFrequency ?? "",
        engagement: b.engagement ?? "",
        products: b.products.join("\n"),
        differentiator: b.differentiator ?? "",
        tone: b.tone ?? b.brandPersonality[0] ?? "",
        contentLikes: b.contentLikes ?? "",
        contentDislikes: b.contentDislikes ?? "",
        competitors: (b.competitors ?? []).join(", "),
        challenges: b.challenges ?? "",
      };
    });
  }, [myBusiness, editing]);

  const stepValid = useMemo(() => {
    switch (step) {
      case 0:
        return Boolean(form.businessName.trim() && form.businessType && form.location.trim());
      case 1:
        return Boolean(form.targetCustomers.trim() && form.mainGoal);
      case 2:
        return Boolean(form.igFollowers && form.postingFrequency && form.engagement);
      case 3:
        return Boolean(form.products.trim() && form.tone);
      default:
        return true;
    }
  }, [step, form]);

  // Already has a finished plan → straight to the dashboard (unless editing).
  if (
    !editing &&
    !generating &&
    myBusiness?.business &&
    myBusiness.posts.length > 0 &&
    myBusiness.business.planStatus !== "generating" &&
    myBusiness.business.planStatus !== "error"
  ) {
    return <Navigate to="/dashboard" replace />;
  }

  const next = () => {
    if (!stepValid) {
      setTouched(true);
      return;
    }
    setTouched(false);
    setError(null);
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };
  const back = () => setStep((s) => Math.max(0, s - 1));

  const proceedWithGeneration = async (data: any) => {
    try {
      await saveBusiness(data);
      try {
        window.localStorage.removeItem(DRAFT_KEY);
      } catch {
        /* ignore */
      }
      navigate("/dashboard?welcome=1", { replace: true });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Something went wrong generating your plan.";
      setError(message);
      toast.error(message);
      setGenerating(false);
      submitting.current = false;
    }
  };

  const handleStartTrial = async () => {
    if (trialBusy || !pendingFormData.current) return;
    setTrialBusy(true);
    setError(null);
    // We generate below; stop the auto-generate effect from also firing.
    autoGenProcessed.current = true;
    try {
      await startTrial();
      setShowPlanSelection(false);
      setGenerating(true);
      toast.success(`Your ${TRIAL_HOURS}-hour free trial has started.`);
      await proceedWithGeneration(pendingFormData.current);
    } catch (e) {
      const message = errorMessage(e, "Couldn't start your free trial.");
      setError(message);
      toast.error(message);
    } finally {
      setTrialBusy(false);
    }
  };

  const handlePlanSelect = async (plan: "starter" | "growth" | "pro") => {
    setSelectedPlan(plan);
    setError(null);
    try {
      setGenerating(true);
      // Save form data to database before Stripe checkout
      if (pendingFormData.current) {
        await saveBusiness({ ...pendingFormData.current, generatePlan: false });
      }
      const result = await createCheckout({
        plan,
        origin: window.location.origin,
        redirectTo: `/onboarding`,
      });
      if (result.url) {
        setCheckoutUrl(result.url);
      } else {
        throw new Error("Failed to create checkout session");
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "Failed to start payment.";
      setError(message);
      toast.error(message);
      setGenerating(false);
    }
  };

  const generate = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setError(null);

    // Check if payment is needed (all users without subscription must pay)
    const needsPayment = usage && !usage.hasSubscription;

    if (needsPayment) {
      // Save form data for after payment
      const goals = form.goals.includes(form.mainGoal)
        ? [form.mainGoal, ...form.goals.filter((g) => g !== form.mainGoal)]
        : [form.mainGoal, ...form.goals];
      pendingFormData.current = {
        businessName: form.businessName.trim(),
        businessType: form.businessType,
        location: form.location.trim(),
        website: form.website.trim() || undefined,
        instagram: form.instagram.trim() || undefined,
        targetCustomers: form.targetCustomers.trim(),
        mainGoal: form.mainGoal,
        goals: goals.filter(Boolean),
        igFollowers: form.igFollowers || undefined,
        postingFrequency: form.postingFrequency || undefined,
        engagement: form.engagement || undefined,
        products: splitList(form.products),
        differentiator: form.differentiator.trim() || undefined,
        tone: form.tone || undefined,
        brandPersonality: form.tone ? [form.tone] : [],
        contentLikes: form.contentLikes.trim() || undefined,
        contentDislikes: form.contentDislikes.trim() || undefined,
        competitors: splitList(form.competitors),
        challenges: form.challenges.trim() || undefined,
      };

      // Show plan selection modal instead of going directly to checkout
      setShowPlanSelection(true);
      submitting.current = false;
      return;
    }

    // No payment needed, proceed directly
    setGenerating(true);
    const goals = form.goals.includes(form.mainGoal)
      ? [form.mainGoal, ...form.goals.filter((g) => g !== form.mainGoal)]
      : [form.mainGoal, ...form.goals];
    await proceedWithGeneration({
      businessName: form.businessName.trim(),
      businessType: form.businessType,
      location: form.location.trim(),
      website: form.website.trim() || undefined,
      instagram: form.instagram.trim() || undefined,
      targetCustomers: form.targetCustomers.trim(),
      mainGoal: form.mainGoal,
      goals: goals.filter(Boolean),
      igFollowers: form.igFollowers || undefined,
      postingFrequency: form.postingFrequency || undefined,
      engagement: form.engagement || undefined,
      products: splitList(form.products),
      differentiator: form.differentiator.trim() || undefined,
      tone: form.tone || undefined,
      brandPersonality: form.tone ? [form.tone] : [],
      contentLikes: form.contentLikes.trim() || undefined,
      contentDislikes: form.contentDislikes.trim() || undefined,
      competitors: splitList(form.competitors),
      challenges: form.challenges.trim() || undefined,
    });
  };

  const generatingSteps = [
    "Studying your business…",
    `Finding opportunities in ${form.location.trim() || "your area"}…`,
    "Writing your marketing strategy…",
    "Planning 30 days of content…",
    "Writing captions, hooks & hashtags…",
    "Scheduling posting times…",
  ];

  const planNotice =
    usage && !usage.hasSubscription
      ? usage.trialAvailable
        ? "Next you can start a free 3-day trial (no card needed) or choose a plan."
        : "You'll complete payment via Stripe after clicking 'Generate my 30-day plan'."
      : null;

  const current = STEPS[step];

  return (
    <div className="relative min-h-screen">
      <GlassBackdrop />
      {generating && <GeneratingScreen steps={generatingSteps} />}
      {checkoutUrl && <CheckoutOverlay url={checkoutUrl} />}
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-6">
        <Link to="/" aria-label="Cloudy home">
          <PilotLogo />
        </Link>
        <p className="text-xs font-medium text-secondary-text">
          Step {step + 1} of {STEPS.length}
        </p>
      </header>

      <main className="mx-auto max-w-3xl px-5 pb-24">
        {/* Progress */}
        <ol className="mb-8 flex gap-1.5">
          {STEPS.map((s, i) => (
            <li
              key={s.id}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors",
                i <= step ? "bg-ink" : "bg-hairline",
              )}
            />
          ))}
        </ol>

        <div className="card-surface p-7 md:p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-forest-600">
            {step === STEPS.length - 1 ? "Review" : "Your business"}
          </p>
          <h1 className="mt-2 font-serif text-3xl font-medium tracking-tight text-ink md:text-4xl">
            {current.title}
          </h1>
          <p className="mt-2 text-sm text-secondary-text md:text-base">{current.blurb}</p>

          <div className="mt-8 space-y-7">
            {step === 0 && (
              <>
                <Field label="Business name">
                  <Input
                    className={inputClass}
                    value={form.businessName}
                    onChange={(e) => set("businessName", e.target.value)}
                    placeholder="e.g. Corner & Bean"
                    autoFocus
                  />
                </Field>
                <Field label="Business type">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {BUSINESS_TYPES.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => set("businessType", b.id)}
                        aria-pressed={form.businessType === b.id}
                        className={cn(
                          "flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left text-sm font-medium transition-colors",
                          form.businessType === b.id
                            ? "border-forest-600 bg-sage text-forest-800"
                            : "border-hairline bg-white text-ink hover:border-forest-300",
                        )}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="Business location" hint="City or neighbourhood — Cloudy uses it for local hashtags and ideas.">
                  <Input
                    className={inputClass}
                    value={form.location}
                    onChange={(e) => set("location", e.target.value)}
                    placeholder="e.g. Portland, Oregon"
                  />
                </Field>
                <div className="grid gap-6 sm:grid-cols-2">
                  <Field label="Website" recommended>
                    <Input
                      className={inputClass}
                      value={form.website}
                      onChange={(e) => set("website", e.target.value)}
                      placeholder="yourbusiness.com"
                    />
                  </Field>
                  <Field label="Instagram" recommended>
                    <Input
                      className={inputClass}
                      value={form.instagram}
                      onChange={(e) => set("instagram", e.target.value)}
                      placeholder="@yourbusiness"
                    />
                  </Field>
                </div>
              </>
            )}

            {step === 1 && (
              <>
                <Field label="Target audience" hint="Who do you want to reach? Be as specific as you like.">
                  <Textarea
                    className={areaClass}
                    value={form.targetCustomers}
                    onChange={(e) => set("targetCustomers", e.target.value)}
                    placeholder="e.g. Young professionals and students within 10 minutes of the shop who care about specialty coffee"
                    autoFocus
                  />
                </Field>
                <Field label="Main marketing goal" hint="Pick the one that matters most this month.">
                  <div className="flex flex-wrap gap-2">
                    {GOALS.map((g) => (
                      <Chip key={g.id} active={form.mainGoal === g.id} onClick={() => set("mainGoal", g.id)}>
                        {g.id}
                      </Chip>
                    ))}
                  </div>
                </Field>
                <Field label="Other goals" optional>
                  <div className="flex flex-wrap gap-2">
                    {GOALS.filter((g) => g.id !== form.mainGoal).map((g) => {
                      const active = form.goals.includes(g.id);
                      return (
                        <Chip
                          key={g.id}
                          active={active}
                          onClick={() =>
                            set("goals", active ? form.goals.filter((x) => x !== g.id) : [...form.goals, g.id])
                          }
                        >
                          {active && <Check className="mr-1 inline size-3.5" />}
                          {g.id}
                        </Chip>
                      );
                    })}
                  </div>
                </Field>
              </>
            )}

            {step === 2 && (
              <>
                <Field label="How many followers do you have?">
                  <div className="flex flex-wrap gap-2">
                    {FOLLOWERS.map((o) => (
                      <Chip key={o.id} active={form.igFollowers === o.id} onClick={() => set("igFollowers", o.id)}>
                        {o.label}
                      </Chip>
                    ))}
                  </div>
                </Field>
                <Field label="How often do you currently post?">
                  <div className="flex flex-wrap gap-2">
                    {FREQUENCY.map((o) => (
                      <Chip key={o.id} active={form.postingFrequency === o.id} onClick={() => set("postingFrequency", o.id)}>
                        {o.label}
                      </Chip>
                    ))}
                  </div>
                </Field>
                <Field label="How engaged is your audience?">
                  <div className="flex flex-wrap gap-2">
                    {ENGAGEMENT.map((o) => (
                      <Chip key={o.id} active={form.engagement === o.id} onClick={() => set("engagement", o.id)}>
                        {o.label}
                      </Chip>
                    ))}
                  </div>
                </Field>
              </>
            )}

            {step === 3 && (
              <>
                <Field
                  label="What products or services do you offer?"
                  hint="For best results, use your exact product or service names, one per line, and add a short description where it helps (e.g. “Honey lavender latte — our best-seller, oat milk by default”). The more specific you are, the more your plan will feature what you actually sell."
                  hintAbove
                >
                  <MenuUploadField
                    value={form.products}
                    onChange={(v) => set("products", v)}
                    placeholder={"Honey lavender latte — our best-seller\nAlmond croissant — baked fresh every morning\nSingle-origin Ethiopian beans — 250g bag"}
                  />
                </Field>
                <Field label="What makes your business different?" optional>
                  <Textarea
                    className={areaClass}
                    value={form.differentiator}
                    onChange={(e) => set("differentiator", e.target.value)}
                    placeholder="e.g. We roast in-house every morning and know most regulars by name"
                  />
                </Field>
                <Field label="Preferred brand tone" hint="Every caption, hook and script will be written in this voice.">
                  <div className="flex flex-wrap gap-2">
                    {TONES.map((t) => (
                      <Chip key={t} active={form.tone === t} onClick={() => set("tone", t)}>
                        {t}
                      </Chip>
                    ))}
                  </div>
                </Field>
              </>
            )}

            {step === 4 && (
              <>
                <Field label="Content you like or want more of" optional>
                  <Textarea
                    className={areaClass}
                    value={form.contentLikes}
                    onChange={(e) => set("contentLikes", e.target.value)}
                    placeholder="e.g. Behind-the-scenes Reels, customer stories, quick tips"
                    autoFocus
                  />
                </Field>
                <Field label="Content you do not want" optional>
                  <Textarea
                    className={areaClass}
                    value={form.contentDislikes}
                    onChange={(e) => set("contentDislikes", e.target.value)}
                    placeholder="e.g. Dancing trends, memes, anything that shows staff faces"
                  />
                </Field>
                <Field label="Main competitors" optional hint="Names or Instagram handles, comma-separated.">
                  <Input
                    className={inputClass}
                    value={form.competitors}
                    onChange={(e) => set("competitors", e.target.value)}
                    placeholder="e.g. Heart Coffee, @stumptowncoffee"
                  />
                </Field>
                <Field label="Your biggest marketing challenges" optional>
                  <Textarea
                    className={areaClass}
                    value={form.challenges}
                    onChange={(e) => set("challenges", e.target.value)}
                    placeholder="e.g. No time to plan, don't know what to film, posts get no engagement"
                  />
                </Field>
              </>
            )}

            {step === 5 && (
              <div className="rounded-2xl border border-hairline bg-paper/60 px-5">
                <Summary label="Business" value={`${form.businessName} · ${BUSINESS_TYPES.find((b) => b.id === form.businessType)?.label ?? ""}`} />
                <Summary label="Location" value={form.location} />
                <Summary label="Audience" value={form.targetCustomers} />
                <Summary label="Main goal" value={form.mainGoal} />
                <Summary label="Social today" value={[FOLLOWERS.find((f) => f.id === form.igFollowers)?.label, FREQUENCY.find((f) => f.id === form.postingFrequency)?.label, ENGAGEMENT.find((f) => f.id === form.engagement)?.label].filter(Boolean).join(" · ")} />
                <Summary label="Offer" value={splitList(form.products).join(", ")} />
                <Summary label="Different because" value={form.differentiator} />
                <Summary label="Tone" value={form.tone} />
                <Summary label="More of" value={form.contentLikes} />
                <Summary label="None of" value={form.contentDislikes} />
                <Summary label="Competitors" value={splitList(form.competitors).join(", ")} />
                <Summary label="Challenges" value={form.challenges} />
              </div>
            )}
          </div>

          {touched && !stepValid && (
            <p className="mt-5 text-sm text-destructive">Please fill in the required fields to continue.</p>
          )}

          {step === STEPS.length - 1 && planNotice && (
            <div className="mt-6 space-y-3 rounded-2xl border border-hairline bg-cream px-4 py-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-forest-700" />
                <p className="text-sm text-ink">{planNotice}</p>
              </div>
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg border border-forest-200 bg-white p-2">
                  <p className="font-semibold text-ink">Starter</p>
                  <p className="text-secondary-text">$19/month</p>
                </div>
                <div className="rounded-lg border border-forest-200 bg-white p-2">
                  <p className="font-semibold text-ink">Growth</p>
                  <p className="text-secondary-text">$29/month</p>
                </div>
                <div className="rounded-lg border border-forest-200 bg-white p-2">
                  <p className="font-semibold text-ink">Pro</p>
                  <p className="text-secondary-text">$55/month</p>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="mt-6 flex items-start gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-ink">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
              <p>{error}</p>
            </div>
          )}

          <div className="mt-9 flex items-center justify-between gap-3">
            <Button type="button" variant="ghost" className="rounded-full" onClick={back} disabled={step === 0 || generating}>
              <ArrowLeft className="size-4" />
              Back
            </Button>
            {step < STEPS.length - 1 ? (
              <Button type="button" className="rounded-full px-6" onClick={next} disabled={!stepValid && touched}>
                Continue
                <ArrowRight className="size-4" />
              </Button>
            ) : (
              <Button type="button" className="rounded-full px-6" onClick={generate} disabled={generating}>
                {generating ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                {error ? "Try again" : "Generate my 30-day plan"}
                {!generating && <ArrowRight className="size-4" />}
              </Button>
            )}
          </div>
        </div>

        {showPlanSelection && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
              <div className="p-8">
                <h2 className="text-3xl font-bold mb-2">Choose Your Plan</h2>
                <p className="text-secondary-text mb-8">Select the plan that works best for your business</p>

                {usage?.trialAvailable && (
                  <div className="mb-8 flex flex-col gap-4 rounded-xl border-2 border-ink p-6 sm:flex-row sm:items-center">
                    <div className="flex-1">
                      <h3 className="text-xl font-bold">Start with a 3-day free trial</h3>
                      <p className="mt-1 text-sm text-secondary-text">
                        Use every tool free for {TRIAL_HOURS} hours, no card needed. When it ends,
                        choose any plan below to keep going.
                      </p>
                    </div>
                    <button
                      onClick={() => void handleStartTrial()}
                      disabled={trialBusy || generating}
                      className="shrink-0 rounded-lg bg-primary px-6 py-2.5 font-medium text-white hover:opacity-90 disabled:opacity-50"
                    >
                      {trialBusy ? "Starting..." : "Start free trial"}
                    </button>
                  </div>
                )}

                <div className="grid md:grid-cols-3 gap-6 mb-8">
                  {(['starter', 'growth', 'pro'] as const).map((planId) => {
                    const plan = {
                      name: PLAN_META[planId].name,
                      price: PLAN_META[planId].price,
                      popular: PLAN_META[planId].popular,
                      features: PLAN_HIGHLIGHTS[planId],
                    };

                    return (
                      <div
                        key={planId}
                        className={cn(
                          'border-2 rounded-xl p-6 cursor-pointer transition-all',
                          plan.popular ? 'border-forest-500 bg-forest-50' : 'border-hairline hover:border-forest-300',
                          selectedPlan === planId ? 'ring-2 ring-primary' : ''
                        )}
                        onClick={() => handlePlanSelect(planId)}
                      >
                        {plan.popular && <div className="text-xs font-bold text-forest-600 mb-2 uppercase">Most Popular</div>}
                        <h3 className="text-xl font-bold mb-2">{plan.name}</h3>
                        <div className="mb-4">
                          <span className="text-3xl font-bold">${plan.price}</span>
                          <span className="text-secondary-text ml-2">/month</span>
                        </div>
                        <button
                          disabled={generating && selectedPlan === planId}
                          className="w-full bg-primary text-white py-2 rounded-lg font-medium mb-6 hover:opacity-90 disabled:opacity-50"
                        >
                          {generating && selectedPlan === planId ? 'Processing...' : 'Select Plan'}
                        </button>
                        <ul className="space-y-3">
                          {plan.features.map((feature, i) => (
                            <li key={i} className="text-sm text-secondary-text flex items-start gap-2">
                              <Check className="size-4 text-forest-500 mt-0.5 flex-shrink-0" />
                              {feature}
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>

                <button
                  onClick={() => {
                    setShowPlanSelection(false);
                    submitting.current = false;
                  }}
                  className="w-full text-secondary-text hover:text-ink py-2 rounded-lg"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
