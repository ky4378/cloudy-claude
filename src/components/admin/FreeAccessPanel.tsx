import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "convex/react";
import { Gift, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

type Plan = "starter" | "growth" | "pro";
type CompUser = {
  email: string | null;
  businessName: string | null;
  plan: string;
  startedAt: number | null;
  endsAt: number | null;
  active: boolean;
  note: string | null;
};

const PLAN_NAME: Record<string, string> = { starter: "Starter", growth: "Growth", pro: "Pro" };

const fmt = (ts: number | null) =>
  ts === null ? "—" : new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/**
 * Admin card: give a founding user free access to a plan for N days (no
 * Stripe, no card), see everyone who has it, and end it early.
 */
export function FreeAccessPanel() {
  const grant = useAction(api.admin.grantFreeAccess);
  const revoke = useAction(api.admin.revokeFreeAccess);
  const list = useAction(api.admin.listFreeAccess);

  const [email, setEmail] = useState("");
  const [plan, setPlan] = useState<Plan>("growth");
  const [days, setDays] = useState(30);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [users, setUsers] = useState<CompUser[] | null>(null);

  const refresh = async () => {
    try {
      setUsers((await list()) as CompUser[]);
    } catch {
      setUsers([]);
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true);
    try {
      const res = await grant({ email: email.trim(), plan, days, note: note.trim() || undefined });
      if (res.ok) {
        toast.success(`${res.email} has ${PLAN_NAME[res.plan]} free until ${fmt(res.endsAt)}.`);
        setEmail("");
        setNote("");
        void refresh();
      } else {
        toast.error(res.reason);
      }
    } catch {
      toast.error("Couldn't give free access. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const onRevoke = async (target: string) => {
    if (!window.confirm(`End free access for ${target} now? Their tools will lock until they choose a plan.`)) return;
    const res = await revoke({ email: target });
    if (res.ok) {
      toast.success(`Free access ended for ${target}.`);
      void refresh();
    } else {
      toast.error(res.reason ?? "Couldn't end free access.");
    }
  };

  return (
    <section className="glass-panel rounded-3xl p-6 sm:p-7">
      <h2 className="flex items-center gap-2 font-serif text-xl font-semibold tracking-tight text-ink">
        <Gift className="size-5 text-forest-600" />
        Founding users
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-[#6e6a60]">
        Give someone free access to a plan. They sign up first, then you enter the email they used. No card or
        Stripe needed. When it ends, Cloudy asks them to choose a paid plan.
      </p>

      <form onSubmit={(e) => void onGrant(e)} className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
        <Input
          type="email"
          required
          placeholder="Their sign-up email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-label="Email"
        />
        <select
          value={plan}
          onChange={(e) => setPlan(e.target.value as Plan)}
          aria-label="Plan"
          className="h-9 rounded-md border border-input bg-white px-3 text-sm"
        >
          <option value="starter">Starter</option>
          <option value="growth">Growth</option>
          <option value="pro">Pro</option>
        </select>
        <div className="flex items-center gap-2">
          <Input
            type="number"
            min={1}
            max={365}
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            aria-label="Days"
            className="w-20"
          />
          <span className="text-sm text-[#6e6a60]">days</span>
        </div>
        <Button type="submit" disabled={busy} className="rounded-xl">
          {busy && <Loader2 className="mr-2 size-4 animate-spin" />}
          Give free access
        </Button>
        <Input
          placeholder="Note (optional), e.g. TikTok @handle"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-label="Note"
          className="sm:col-span-4"
        />
      </form>

      <div className="mt-6">
        {users === null ? (
          <Loader2 className="size-4 animate-spin text-forest-500" />
        ) : users.length === 0 ? (
          <p className="text-sm text-[#8f8b83]">No one has free access yet.</p>
        ) : (
          <ul className="divide-y divide-hairline rounded-2xl border border-hairline bg-white">
            {users.map((u) => (
              <li key={`${u.email}-${u.startedAt}`} className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink">{u.businessName ?? u.email}</p>
                  <p className="truncate text-xs text-[#8f8b83]">
                    {u.email}
                    {u.note ? ` · ${u.note}` : ""}
                  </p>
                </div>
                <span className="text-xs text-[#6e6a60]">
                  {PLAN_NAME[u.plan] ?? u.plan} · {u.active ? `until ${fmt(u.endsAt)}` : `ended ${fmt(u.endsAt)}`}
                </span>
                {u.active && u.email && (
                  <Button variant="outline" size="sm" className="rounded-xl" onClick={() => void onRevoke(u.email!)}>
                    End now
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
