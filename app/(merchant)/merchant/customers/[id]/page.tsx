"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Crown, Mail, MessageCircle, Pencil, Phone, Shield, ShoppingCart, Sparkles, Star, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { CollectForm } from "@/components/merchant/collect-form";
import { Empty, Pill, daysAgo, money, when, whatsappNumber } from "@/components/merchant/ops-ui";
import { useBusinessProfile, useUpdateCustomer } from "@/lib/hooks/use-life-data";
import { useCustomerProfile } from "@/lib/hooks/use-merchant-ops";
import { useAdjustCredit, useCustomerCredit, usePayWithCredit } from "@/lib/hooks/use-store-credit";
import { cn } from "@/lib/utils";

type TabKey = "overview" | "purchases" | "credit" | "details";
const TABS: { key: TabKey; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "purchases", label: "Purchases" },
  { key: "credit", label: "Store credit" },
  { key: "details", label: "Details" },
];

const KIND: Record<string, { label: string; tone: "success" | "danger" | "warning" | "neutral" }> = {
  ISSUE: { label: "Credit issued", tone: "success" },
  SPEND: { label: "Credit spent", tone: "danger" },
  ADJUSTMENT: { label: "Adjustment", tone: "warning" },
  REVERSAL: { label: "Credit returned", tone: "success" },
};

function tierOf(spend: number) {
  if (spend >= 1_000_000) return { label: "VIP", icon: Crown, className: "border-purple-500/30 bg-purple-500/10 text-purple-600" };
  if (spend >= 500_000) return { label: "Gold", icon: Star, className: "border-amber-500/30 bg-amber-500/10 text-amber-600" };
  if (spend >= 100_000) return { label: "Silver", icon: Shield, className: "border-slate-500/30 bg-slate-500/10 text-slate-500" };
  return null;
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "danger" | "success" | "violet" }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn("mt-1 truncate text-xl font-bold tabular-nums", tone === "danger" && "text-destructive", tone === "success" && "text-emerald-600", tone === "violet" && "text-violet-600 dark:text-violet-400")}>{value}</p>
      {hint ? <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export default function CustomerProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { data, isLoading, error } = useCustomerProfile(id);
  const credit = useCustomerCredit(id);
  const { data: business } = useBusinessProfile();
  const update = useUpdateCustomer();
  const adjust = useAdjustCredit(id);
  const payWithCredit = usePayWithCredit();

  const [tab, setTab] = useState<TabKey>("overview");
  const [collectingId, setCollectingId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", email: "", notes: "" });
  const [adjusting, setAdjusting] = useState(false);
  const [direction, setDirection] = useState<"add" | "remove">("remove");
  const [amountText, setAmountText] = useState("");
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const profile = business as any;
  const businessName: string = profile?.businessName ?? "our store";
  const pointValue = Number(profile?.loyaltyRedemptionValue ?? 0);
  const loyaltyOn = !!profile?.loyaltyEnabled && pointValue > 0;

  const rhythm = useMemo(() => {
    const dates = (data?.recent ?? []).filter((sale) => sale.status === "PAID").map((sale) => new Date(sale.createdAt).getTime()).sort((a, b) => a - b);
    if (dates.length < 3) return null;
    const gaps = dates.slice(1).map((time, index) => (time - dates[index]) / 86_400_000);
    return Math.max(1, Math.round(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length));
  }, [data?.recent]);

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (error || !data) return <Empty>We couldn't load this customer.</Empty>;

  const { customer, stats, currency } = data;
  const m = (value: unknown) => money(currency, value);
  const first = customer.name.trim().split(/\s+/)[0];
  const balance = stats.balance;
  const creditBalance = credit.data?.balance ?? 0;
  const points = customer.loyaltyPoints ?? 0;
  const tier = tierOf(stats.lifetimeSpend);
  const TierIcon = tier?.icon;
  const daysSince = stats.lastPurchaseAt ? Math.floor((Date.now() - new Date(stats.lastPurchaseAt).getTime()) / 86_400_000) : null;
  const wa = (text: string) => `https://wa.me/${whatsappNumber(customer.phone ?? "")}?text=${encodeURIComponent(text)}`;

  const reminder = [`Hello ${first}, a friendly reminder that you have an unpaid balance of ${m(balance)}:`, ...data.pending.slice(0, 5).map((sale) => `- ${sale.receiptNumber}: ${m(sale.balance)}`), "Thank you!"].join("\n");
  const creditNote = `Hello ${first}, you have ${m(creditBalance)} store credit waiting at ${businessName}. Come by and use it!`;
  const winBack = `Hello ${first}, it's been a while since we saw you at ${businessName}. We'd love to have you back!`;

  const actions: { key: string; tone: "danger" | "warning" | "violet" | "success"; title: string; detail: string; href?: string; label?: string; onClick?: () => void }[] = [];
  if (balance > 0) actions.push({ key: "owes", tone: "danger", title: `Collect ${m(balance)}`, detail: `${stats.pendingCount} unpaid sale${stats.pendingCount === 1 ? "" : "s"}, oldest ${daysAgo(data.pending[0]?.createdAt)}.`, href: customer.phone ? wa(reminder) : undefined, label: "Send reminder" });
  if (creditBalance > 0) actions.push({ key: "credit", tone: "violet", title: `${m(creditBalance)} store credit unspent`, detail: balance > 0 ? "They can pay what they owe from it." : "Let them know it's waiting.", href: customer.phone ? wa(creditNote) : undefined, label: "Tell them" });
  if (loyaltyOn && points > 0) actions.push({ key: "points", tone: "success", title: `${points} loyalty points`, detail: `Worth ${m(points * pointValue)} off their next purchase.` });
  if (daysSince !== null && daysSince > Math.max(45, (rhythm ?? 0) * 2)) actions.push({ key: "winback", tone: "warning", title: `Hasn't bought in ${daysSince} days`, detail: rhythm ? `They usually buy about every ${rhythm} days.` : "A friendly message can bring them back.", href: customer.phone ? wa(winBack) : undefined, label: "Win back" });
  if (stats.orders === 0) actions.push({ key: "new", tone: "success", title: "No purchases yet", detail: "Ring up their first sale to start their history.", href: "/merchant/pos", label: "New sale" });

  function openEdit() {
    setForm({ name: customer.name, phone: customer.phone ?? "", email: customer.email ?? "", notes: customer.notes ?? "" });
    setEditing(true);
  }

  async function saveEdit(event: React.FormEvent) {
    event.preventDefault();
    setProblem(null);
    try {
      await update.mutateAsync({ id: customer.id, data: { name: form.name.trim(), phone: form.phone.trim() || undefined, email: form.email.trim() || undefined, notes: form.notes.trim() || undefined } });
      setEditing(false);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't save.");
    }
  }

  async function saveAdjust(event: React.FormEvent) {
    event.preventDefault();
    setProblem(null);
    const value = Number(amountText);
    if (!Number.isFinite(value) || value <= 0) return setProblem("Enter an amount.");
    try {
      await adjust.mutateAsync({ amount: direction === "add" ? value : -value, reason: reason.trim() });
      setAdjusting(false);
      setAmountText("");
      setReason("");
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't adjust the balance.");
    }
  }

  async function useCredit(saleId: string, due: number) {
    const pay = Math.min(due, creditBalance);
    if (!window.confirm(`Pay ${m(pay)} of this sale from ${first}'s store credit?`)) return;
    setProblem(null);
    try {
      await payWithCredit.mutateAsync({ saleId });
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't use the credit.");
    }
  }

  const toneClass = { danger: "border-destructive/30 bg-destructive/5", warning: "border-amber-500/30 bg-amber-500/5", violet: "border-violet-500/30 bg-violet-500/5", success: "border-emerald-500/30 bg-emerald-500/5" };

  return (
    <div className="space-y-5">
      <Button asChild variant="ghost" size="sm"><Link href="/merchant/customers"><ArrowLeft className="mr-1.5 h-4 w-4" /> Customers</Link></Button>

      <Card className="overflow-hidden">
        <div className="h-20 bg-gradient-to-r from-primary/30 via-violet-500/20 to-sky-500/20" />
        <CardContent className="-mt-10 flex flex-wrap items-end gap-4 p-5 pt-0">
          <div className="flex h-20 w-20 items-center justify-center rounded-2xl border-4 border-card bg-primary text-2xl font-bold text-primary-foreground shadow-lg">
            {customer.name.split(/\s+/).map((part: string) => part[0]).slice(0, 2).join("").toUpperCase()}
          </div>
          <div className="min-w-0 flex-1 pb-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold">{customer.name}</h1>
              {tier && TierIcon ? <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold", tier.className)}><TierIcon className="h-3 w-3" />{tier.label}</span> : null}
              {balance > 0 ? <Pill tone="danger">Owes money</Pill> : null}
              {creditBalance > 0 ? <Pill tone="primary">Has credit</Pill> : null}
              {stats.orders === 0 ? <Pill>New customer</Pill> : null}
            </div>
            <p className="text-sm text-muted-foreground">{customer.phone ?? customer.email ?? "No contact on file"} · customer since {new Date(customer.createdAt).toLocaleDateString()}</p>
          </div>
          <div className="flex flex-wrap gap-2 pb-1">
            {customer.phone ? <Button asChild variant="outline" size="sm"><a href={`tel:${customer.phone}`}><Phone className="mr-1.5 h-4 w-4" /> Call</a></Button> : null}
            {customer.phone ? <Button asChild variant="outline" size="sm"><a href={`https://wa.me/${whatsappNumber(customer.phone)}`} target="_blank" rel="noreferrer"><MessageCircle className="mr-1.5 h-4 w-4" /> WhatsApp</a></Button> : null}
            {customer.email ? <Button asChild variant="outline" size="sm"><a href={`mailto:${customer.email}`}><Mail className="mr-1.5 h-4 w-4" /> Email</a></Button> : null}
            <Button asChild size="sm"><Link href="/merchant/pos"><ShoppingCart className="mr-1.5 h-4 w-4" /> New sale</Link></Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat label="Lifetime spend" value={m(stats.lifetimeSpend)} />
        <Stat label="Orders" value={String(stats.orders)} hint={`Average ${m(stats.averageOrder)}`} />
        <Stat label="Last purchase" value={stats.lastPurchaseAt ? daysAgo(stats.lastPurchaseAt) : "None yet"} hint={rhythm ? `Buys about every ${rhythm} days` : undefined} />
        <Stat label="Loyalty points" value={String(points)} hint={loyaltyOn ? `Worth ${m(points * pointValue)}` : undefined} tone={points > 0 ? "success" : undefined} />
        <Stat label="Store credit" value={m(creditBalance)} tone={creditBalance > 0 ? "violet" : undefined} />
        <Stat label="Owes" value={m(balance)} hint={balance > 0 ? `${stats.pendingCount} unpaid` : "All settled"} tone={balance > 0 ? "danger" : undefined} />
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-xl border bg-muted/30 p-1">
        {TABS.map((item) => (
          <button key={item.key} type="button" onClick={() => setTab(item.key)} className={cn("flex-1 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-colors", tab === item.key ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {item.label}
          </button>
        ))}
      </div>

      {problem ? <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{problem}</p> : null}

      {tab === "overview" ? (
        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-3 p-4">
              <p className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-primary" /> What to do next</p>
              {actions.length === 0 ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground"><Check className="h-4 w-4 text-emerald-500" /> Nothing needs attention. {first} is in good standing.</p>
              ) : (
                <div className="grid gap-2 md:grid-cols-2">
                  {actions.map((action) => (
                    <div key={action.key} className={cn("flex items-center gap-3 rounded-xl border p-3", toneClass[action.tone])}>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">{action.title}</p>
                        <p className="text-xs text-muted-foreground">{action.detail}</p>
                      </div>
                      {action.href ? (
                        <Button asChild size="sm" variant="outline"><a href={action.href} target={action.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer">{action.label}<ArrowRight className="ml-1 h-3.5 w-3.5" /></a></Button>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {data.pending.length > 0 ? (
            <Card className="border-destructive/30">
              <CardContent className="space-y-3 p-4">
                <p className="text-sm font-semibold">Unpaid sales · {m(balance)}</p>
                {data.pending.map((sale) => (
                  <div key={sale.id} className="space-y-3 rounded-lg border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold">{sale.receiptNumber}</p>
                        <p className="text-xs text-muted-foreground">{sale.summary} · {when(sale.createdAt)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-destructive">{m(sale.balance)}</p>
                        {sale.amountPaid > 0 ? <p className="text-[11px] text-muted-foreground">paid {m(sale.amountPaid)} of {m(sale.total)}</p> : null}
                      </div>
                      <div className="flex gap-2">
                        {creditBalance > 0 ? <Button size="sm" variant="outline" disabled={payWithCredit.isPending} onClick={() => useCredit(sale.id, sale.balance)}><Wallet className="mr-1.5 h-3.5 w-3.5" /> Use credit</Button> : null}
                        <Button size="sm" variant={collectingId === sale.id ? "secondary" : "default"} onClick={() => setCollectingId(collectingId === sale.id ? null : sale.id)}>{collectingId === sale.id ? "Close" : "Collect"}</Button>
                      </div>
                    </div>
                    {collectingId === sale.id ? <CollectForm saleId={sale.id} balance={sale.balance} currency={currency} onDone={() => setCollectingId(null)} /> : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardContent className="space-y-3 p-4">
              <p className="text-sm font-semibold">Favourite products</p>
              {data.favourites.length === 0 ? <Empty>Nothing yet.</Empty> : data.favourites.map((item, index) => (
                <div key={`${item.name}-${index}`} className="space-y-1">
                  <div className="flex justify-between gap-2 text-sm"><span className="truncate">{item.name}</span><span className="text-xs text-muted-foreground">{item.units} bought</span></div>
                  <div className="h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${Math.max(6, (item.units / data.favourites[0].units) * 100)}%` }} /></div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {tab === "purchases" ? (
        <Card>
          <CardContent className="space-y-1 p-4">
            {data.recent.length === 0 ? <Empty>No purchases yet.</Empty> : data.recent.map((sale) => (
              <div key={sale.id} className="flex items-center justify-between gap-3 border-b py-3 text-sm last:border-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{sale.receiptNumber}</span>
                    {sale.status === "PENDING" ? <Pill tone="warning">Unpaid</Pill> : sale.status !== "PAID" ? <Pill>{sale.status.toLowerCase()}</Pill> : null}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">{sale.summary} · {when(sale.createdAt)}</p>
                </div>
                <span className="font-semibold tabular-nums">{m(sale.total)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {tab === "credit" ? (
        <div className="space-y-4">
          <Card className="overflow-hidden border-violet-500/30">
            <CardContent className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-br from-violet-500/15 to-transparent p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-violet-600 dark:text-violet-400">Store credit balance</p>
                <p className="text-4xl font-bold tabular-nums">{m(creditBalance)}</p>
                <p className="text-xs text-muted-foreground">Issued {m(credit.data?.lifetimeIssued ?? 0)} · spent {m(credit.data?.lifetimeSpent ?? 0)} · never expires</p>
              </div>
              <Button variant="outline" onClick={() => { setProblem(null); setDirection("remove"); setAdjusting(true); }}>Adjust balance</Button>
            </CardContent>
          </Card>
          <p className="text-xs text-muted-foreground">Credit is issued when you refund a sale to store credit, from the sale's "Return items". The customer spends it at any till by choosing "Credit" as the payment method.</p>
          <Card>
            <CardContent className="p-0">
              {(credit.data?.entries ?? []).length === 0 ? <Empty>No credit activity yet.</Empty> : (
                <div className="divide-y">
                  {credit.data!.entries.map((entry) => (
                    <div key={entry.id} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2"><Pill tone={KIND[entry.kind].tone}>{KIND[entry.kind].label}</Pill></div>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">{entry.reason ?? "No reason given"} · {entry.actorName} · {when(entry.createdAt)}</p>
                      </div>
                      <div className="text-right">
                        <p className={cn("font-bold tabular-nums", entry.amount < 0 ? "text-destructive" : "text-emerald-600")}>{entry.amount > 0 ? "+" : ""}{m(entry.amount)}</p>
                        <p className="text-[11px] text-muted-foreground">balance {m(entry.balanceAfter)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {tab === "details" ? (
        <Card>
          <CardContent className="space-y-4 p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">Contact and notes</p>
              <Button size="sm" variant="outline" onClick={openEdit}><Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit</Button>
            </div>
            <dl className="grid gap-4 sm:grid-cols-2">
              {[["Name", customer.name], ["Phone", customer.phone], ["Email", customer.email], ["Customer since", new Date(customer.createdAt).toLocaleDateString()], ["First purchase", stats.firstPurchaseAt ? new Date(stats.firstPurchaseAt).toLocaleDateString() : "None yet"]].map(([label, value]) => (
                <div key={label as string}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-sm font-medium">{value || "Not provided"}</dd></div>
              ))}
            </dl>
            <div><p className="text-xs text-muted-foreground">Notes</p><p className="text-sm">{customer.notes || "No notes."}</p></div>
          </CardContent>
        </Card>
      ) : null}

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Edit customer</DialogTitle></DialogHeader>
          <form onSubmit={saveEdit} className="space-y-3">
            <div className="space-y-1"><Label>Name</Label><Input value={form.name} onChange={(event) => setForm((f) => ({ ...f, name: event.target.value }))} required /></div>
            <div className="space-y-1"><Label>Phone</Label><Input value={form.phone} onChange={(event) => setForm((f) => ({ ...f, phone: event.target.value }))} /></div>
            <div className="space-y-1"><Label>Email</Label><Input type="email" value={form.email} onChange={(event) => setForm((f) => ({ ...f, email: event.target.value }))} /></div>
            <div className="space-y-1"><Label>Notes</Label><Input value={form.notes} onChange={(event) => setForm((f) => ({ ...f, notes: event.target.value }))} /></div>
            {problem ? <p className="text-xs text-destructive">{problem}</p> : null}
            <Button type="submit" className="w-full" disabled={update.isPending || !form.name.trim()}>Save changes</Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={adjusting} onOpenChange={setAdjusting}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Adjust store credit</DialogTitle></DialogHeader>
          <form onSubmit={saveAdjust} className="space-y-3">
            <p className="text-sm text-muted-foreground">Current balance {m(creditBalance)}. Every adjustment is recorded with your name and reason.</p>
            <div className="flex gap-2">
              {(["remove", "add"] as const).map((key) => (
                <button key={key} type="button" onClick={() => setDirection(key)} className={cn("flex-1 rounded-lg border py-2 text-sm font-medium", direction === key ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground")}>{key === "add" ? "Add credit" : "Remove credit"}</button>
              ))}
            </div>
            <Input inputMode="decimal" value={amountText} onChange={(event) => setAmountText(event.target.value.replace(/[^0-9.]/g, ""))} placeholder={`Amount (${currency})`} autoFocus />
            <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason, e.g. correcting a mistake" maxLength={200} />
            {problem ? <p className="text-xs text-destructive">{problem}</p> : null}
            <Button type="submit" className="w-full" disabled={adjust.isPending || !amountText || reason.trim().length < 3}>Save adjustment</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}