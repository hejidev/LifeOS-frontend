"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, CheckCircle2, ClipboardList, Eye, EyeOff, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, PageHeader, Pill, Tile, money, when } from "@/components/merchant/ops-ui";
import { useBizProducts, useBizProfile } from "@/lib/hooks/use-life-data";
import { useStocktake, useStocktakeActions, useStocktakes } from "@/lib/hooks/use-stocktake";
import type { StocktakeItem, StocktakeSummary } from "@/lib/hooks/use-stocktake";
import { cn } from "@/lib/utils";

const TONES = { OPEN: "primary", COMPLETED: "success", CANCELLED: "neutral" } as const;
const select = "flex h-10 w-full rounded-lg border bg-background px-3 text-sm";

function Session({ id, currency, onBack }: { id: string; currency: string; onBack: () => void }) {
  const { data, isLoading } = useStocktake(id);
  const actions = useStocktakeActions();
  const [local, setLocal] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<"all" | "uncounted" | "mismatch">("all");
  const [query, setQuery] = useState("");
  const [blind, setBlind] = useState(false);
  const [review, setReview] = useState(false);
  const [result, setResult] = useState<StocktakeSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = data?.status === "OPEN";
  const valueOf = (item: StocktakeItem) => (item.productId in local ? local[item.productId] : item.counted === null ? "" : String(item.counted));

  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (data?.items ?? []).filter((item) => {
      const typed = valueOf(item);
      const counted = typed === "" ? null : Number(typed);
      if (filter === "uncounted" && counted !== null) return false;
      if (filter === "mismatch" && (counted === null || counted === item.expected)) return false;
      return !needle || item.name.toLowerCase().includes(needle);
    });
  }, [data, local, filter, query]);

  async function commit(item: StocktakeItem) {
    const typed = local[item.productId];
    if (typed === undefined) return;
    const counted = typed === "" ? null : parseInt(typed, 10);
    if (counted === item.counted) return;
    setError(null);
    try {
      await actions.save.mutateAsync({ id, counts: [{ productId: item.productId, counted }] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save that count.");
    }
  }

  async function finish() {
    setError(null);
    try {
      setResult(await actions.complete.mutateAsync(id));
      setReview(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't apply the count.");
    }
  }

  if (isLoading || !data) return <Skeleton className="h-96 w-full" />;
  const summary = result ?? data.summary;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="mr-1.5 h-4 w-4" /> All counts</Button>
        <h2 className="text-lg font-bold">{data.name}</h2>
        <Pill tone={TONES[data.status]}>{data.status.toLowerCase()}</Pill>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Counted" value={`${summary.counted} of ${summary.total}`} />
        <Tile label="Don't match" value={String(summary.mismatches)} tone={summary.mismatches > 0 ? "danger" : undefined} />
        <Tile label="Missing stock" value={money(currency, summary.shortageValue)} hint={`${summary.shortageUnits} units at cost`} tone={summary.shortageUnits > 0 ? "danger" : undefined} />
        <Tile label="Extra stock" value={money(currency, summary.surplusValue)} hint={`${summary.surplusUnits} units at cost`} />
      </div>

      {result ? (
        <p className="flex items-center gap-2 rounded-lg bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-4 w-4" /> Count applied. {result.mismatches} product{result.mismatches === 1 ? "" : "s"} corrected, each recorded in stock history.</p>
      ) : null}
      {error ? <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search products" className="w-56" />
        {(["all", "uncounted", "mismatch"] as const).map((key) => (
          <button key={key} type="button" onClick={() => setFilter(key)} className={cn("rounded-full border px-3 py-1 text-xs font-medium", filter === key ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted")}>{key === "all" ? "All" : key === "uncounted" ? "Not counted" : "Don't match"}</button>
        ))}
        {open ? (
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setBlind((value) => !value)}>{blind ? <Eye className="mr-1.5 h-4 w-4" /> : <EyeOff className="mr-1.5 h-4 w-4" />}{blind ? "Show expected" : "Hide expected"}</Button>
            <Button variant="outline" size="sm" className="text-destructive" onClick={() => window.confirm("Cancel this count? Nothing is changed.") && actions.cancel.mutate(id, { onSuccess: onBack })}>Cancel count</Button>
            <Button size="sm" disabled={summary.counted === 0} onClick={() => setReview(true)}>Review and apply</Button>
          </div>
        ) : null}
      </div>

      <Card>
        <CardContent className="p-0">
          {items.length === 0 ? (
            <Empty>No products match.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b text-left text-xs text-muted-foreground">
                  <tr><th className="px-4 py-2 font-medium">Product</th><th className="px-4 py-2 text-right font-medium">Expected</th><th className="w-32 px-4 py-2 font-medium">Counted</th><th className="px-4 py-2 text-right font-medium">Difference</th></tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const typed = valueOf(item);
                    const counted = typed === "" ? null : Number(typed);
                    const delta = counted === null ? null : counted - item.expected;
                    return (
                      <tr key={item.productId} className="border-b last:border-0">
                        <td className="px-4 py-2"><p className="font-medium">{item.name}</p>{item.category ? <p className="text-[11px] text-muted-foreground">{item.category}</p> : null}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{blind && open ? "•••" : item.expected}</td>
                        <td className="px-4 py-2">
                          {open ? (
                            <Input
                              inputMode="numeric"
                              value={typed}
                              onChange={(event) => setLocal((current) => ({ ...current, [item.productId]: event.target.value.replace(/\D/g, "").slice(0, 7) }))}
                              onBlur={() => void commit(item)}
                              onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
                              className="h-9 w-24"
                            />
                          ) : (
                            <span>{item.counted ?? "-"}</span>
                          )}
                        </td>
                        <td className={cn("px-4 py-2 text-right font-semibold tabular-nums", delta !== null && delta < 0 && "text-destructive", delta !== null && delta > 0 && "text-emerald-600")}>
                          {delta === null ? "" : blind && open ? (delta === 0 ? "✓" : "≠") : delta > 0 ? `+${delta}` : delta}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={review} onOpenChange={setReview}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Apply this count?</DialogTitle></DialogHeader>
          <div className="space-y-3 text-sm">
            <p>{summary.mismatches} product{summary.mismatches === 1 ? "" : "s"} will be corrected: {summary.shortageUnits} units missing ({money(currency, summary.shortageValue)} at cost) and {summary.surplusUnits} extra ({money(currency, summary.surplusValue)}).</p>
            <p className="text-muted-foreground">Products you haven't counted stay as they are. Sales made while you were counting are kept. This can't be undone, but every change appears in stock history.</p>
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setReview(false)}>Keep counting</Button><Button disabled={actions.complete.isPending} onClick={finish}>Apply count</Button></div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function StockCountPage() {
  const { data: profile } = useBizProfile();
  const currency: string = profile?.currency ?? "NGN";
  const list = useStocktakes();
  const products = useBizProducts(true);
  const actions = useStocktakeActions();
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [error, setError] = useState<string | null>(null);

  const categories = useMemo(() => [...new Set((products.data ?? []).map((product) => product.category).filter(Boolean) as string[])].sort(), [products.data]);

  async function start(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const created = await actions.create.mutateAsync({ name: name.trim() || undefined, category: category || undefined });
      setCreating(false);
      setName("");
      setCategory("");
      setOpenId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't start the count.");
    }
  }

  if (openId) return <Session id={openId} currency={currency} onBack={() => setOpenId(null)} />;

  return (
    <div className="space-y-4">
      <PageHeader icon={ClipboardList} title="Stock count" subtitle="Count the shelves, compare with the system and fix the differences" actions={<Button onClick={() => { setCreating(true); setError(null); }}><Plus className="mr-1.5 h-4 w-4" /> Start a count</Button>} />

      <Card>
        <CardContent className="p-0">
          {list.isLoading ? (
            <div className="space-y-2 p-4">{Array.from({ length: 3 }).map((_, index) => <Skeleton key={index} className="h-14 w-full" />)}</div>
          ) : (list.data ?? []).length === 0 ? (
            <Empty>No counts yet. Start one to find missing or extra stock.</Empty>
          ) : (
            <div className="divide-y">
              {(list.data ?? []).map((row) => (
                <button key={row.id} type="button" onClick={() => setOpenId(row.id)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-muted/40">
                  <div className="min-w-0 flex-1 basis-56">
                    <div className="flex items-center gap-1.5"><span className="text-sm font-semibold">{row.name}</span><Pill tone={TONES[row.status]}>{row.status.toLowerCase()}</Pill></div>
                    <p className="text-xs text-muted-foreground">Started by {row.createdByName} · {when(row.createdAt)}</p>
                  </div>
                  <span className="text-xs text-muted-foreground">{row.counted} of {row.total} counted</span>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Start a stock count</DialogTitle></DialogHeader>
          <form onSubmit={start} className="space-y-3">
            <p className="text-sm text-muted-foreground">This snapshots what the system expects at this location. You can keep selling while you count.</p>
            <div className="space-y-1"><Label>Name (optional)</Label><Input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="e.g. Month-end count" /></div>
            <div className="space-y-1">
              <Label>Only count a category (optional)</Label>
              <select className={select} value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="">Everything</option>
                {categories.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </div>
            {error ? <p className="text-xs text-destructive">{error}</p> : null}
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setCreating(false)}>Cancel</Button><Button type="submit" disabled={actions.create.isPending}>Start</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}