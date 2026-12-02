"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Minus, Plus, RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { staffApi } from "@/lib/api/staff-client";
import { estimateReturn, remainingUnits } from "@/lib/returns";
import { cn } from "@/lib/utils";

interface SaleItem {
  id: string;
  name: string;
  quantity: number;
  returned: number;
  lineTotal: number;
}

interface RecentSale {
  id: string;
  receiptNumber: string;
  subtotal: number;
  total: number;
  refundedTotal: number;
  customerName: string | null;
  createdAt: string;
  summary: string;
  items: SaleItem[];
  hasPendingRequest: boolean;
}

interface MyRequest {
  id: string;
  receiptNumber: string;
  amount: number;
  reason: string;
  status: "PENDING" | "APPROVED" | "DECLINED" | "CANCELLED";
  decisionNote: string | null;
  items: { name: string; quantity: number }[] | null;
}

const STATUS_STYLE = { PENDING: "text-amber-600", APPROVED: "text-emerald-600", DECLINED: "text-destructive", CANCELLED: "text-muted-foreground" };

export function StaffReturnsDialog({ open, onOpenChange, currency, enabled }: { open: boolean; onOpenChange: (open: boolean) => void; currency: string; enabled: boolean }) {
  const [query, setQuery] = useState("");
  const [sales, setSales] = useState<RecentSale[]>([]);
  const [mine, setMine] = useState<MyRequest[]>([]);
  const [pickedSale, setPickedSale] = useState<string | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [restock, setRestock] = useState(true);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const money = (value: number) => `${currency} ${Number(value).toLocaleString()}`;
  const options = { redirectOnExpire: false, timeoutMs: 10000 };

  const load = useCallback(async () => {
    if (!enabled) return;
    try {
      const [recent, requests] = await Promise.all([
        staffApi.get<{ sales: RecentSale[] }>(`/staff-pos/sales/recent?search=${encodeURIComponent(query.trim())}`, options),
        staffApi.get<{ requests: MyRequest[] }>("/staff-pos/refund-requests", options),
      ]);
      setSales(recent.sales);
      setMine(requests.requests);
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Couldn't load sales." });
    }
  }, [enabled, query]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => void load(), 300);
    return () => clearTimeout(timer);
  }, [open, load]);

  const active = sales.find((sale) => sale.id === pickedSale) ?? null;
  const estimate = useMemo(() => (active ? estimateReturn(active, quantities) : null), [active, quantities]);

  function begin(sale: RecentSale) {
    setPickedSale(sale.id);
    setQuantities({});
    setRestock(true);
    setReason("");
    setMessage(null);
  }

  function change(itemId: string, delta: number, max: number) {
    setQuantities((current) => ({ ...current, [itemId]: Math.max(0, Math.min(max, (current[itemId] ?? 0) + delta)) }));
  }

  async function submit() {
    if (!active || !estimate) return;
    setBusy(true);
    setMessage(null);
    try {
      const items = Object.entries(quantities).filter(([, quantity]) => quantity > 0).map(([itemId, quantity]) => ({ itemId, quantity }));
      await staffApi.post("/staff-pos/refund-requests", { saleId: active.id, reason: reason.trim(), items, restock }, options);
      setPickedSale(null);
      setMessage({ ok: true, text: "Sent to the owner. You'll get a notification when they decide." });
      await load();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Couldn't send the request." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] max-w-md flex-col">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><RotateCcw className="h-4 w-4 text-primary" /> Request a return</DialogTitle></DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pt-1">
          <p className="text-xs text-muted-foreground">Pick the sale, then the items coming back. Only the owner can approve it.</p>
          {!enabled ? <p className="rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-600">You need to be online to request a return.</p> : null}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by receipt number" className="h-9 pl-9" />
          </div>
          {message ? <p className={cn("text-xs", message.ok ? "text-emerald-600" : "text-destructive")}>{message.text}</p> : null}

          <div className="space-y-2">
            {sales.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">No recent sales found.</p> : null}
            {sales.map((sale) => (
              <div key={sale.id} className="rounded-xl border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{sale.receiptNumber}</p>
                    <p className="truncate text-xs text-muted-foreground">{sale.summary}</p>
                    <p className="text-[11px] text-muted-foreground">{new Date(sale.createdAt).toLocaleString()}{sale.customerName ? ` · ${sale.customerName}` : ""}</p>
                  </div>
                  <span className="shrink-0 text-sm font-bold">{money(sale.total - sale.refundedTotal)}</span>
                </div>

                {sale.hasPendingRequest ? (
                  <p className="mt-2 text-xs font-medium text-amber-600">Waiting for the owner</p>
                ) : active?.id === sale.id && estimate ? (
                  <div className="mt-3 space-y-3">
                    <div className="divide-y rounded-lg border">
                      {sale.items.map((item) => {
                        const max = remainingUnits(item);
                        const value = quantities[item.id] ?? 0;
                        return (
                          <div key={item.id} className="flex items-center gap-2 px-2.5 py-2">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm">{item.name}</p>
                              <p className="text-[11px] text-muted-foreground">{max > 0 ? `${max} of ${item.quantity} returnable` : "Already returned"}</p>
                            </div>
                            {max > 0 ? (
                              <div className="flex items-center rounded-lg bg-muted">
                                <button type="button" aria-label="Fewer" disabled={value === 0} onClick={() => change(item.id, -1, max)} className="flex h-8 w-8 items-center justify-center disabled:opacity-30"><Minus className="h-3.5 w-3.5" /></button>
                                <span className="w-6 text-center text-sm font-semibold">{value}</span>
                                <button type="button" aria-label="More" disabled={value >= max} onClick={() => change(item.id, 1, max)} className="flex h-8 w-8 items-center justify-center disabled:opacity-30"><Plus className="h-3.5 w-3.5" /></button>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                    <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={restock} onChange={(event) => setRestock(event.target.checked)} /> Items are fine to resell. Untick if damaged.</label>
                    <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Why is it being returned?" maxLength={200} />
                    <p className="text-xs text-muted-foreground">Estimated refund: <span className="font-semibold text-foreground">{money(estimate.amount)}</span></p>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" className="flex-1" onClick={() => setPickedSale(null)}>Cancel</Button>
                      <Button size="sm" className="flex-1" disabled={busy || estimate.count === 0 || reason.trim().length < 3 || !enabled} onClick={submit}>Send request</Button>
                    </div>
                  </div>
                ) : (
                  <Button size="sm" variant="outline" className="mt-2 w-full" disabled={!enabled} onClick={() => begin(sale)}>Choose items to return</Button>
                )}
              </div>
            ))}
          </div>

          {mine.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground">Your requests</p>
              {mine.slice(0, 8).map((request) => (
                <div key={request.id} className="flex items-start justify-between gap-2 rounded-lg bg-muted/30 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium">{request.receiptNumber} · {money(request.amount)}</p>
                    <p className="truncate text-muted-foreground">{request.items ? request.items.map((item) => `${item.quantity} × ${item.name}`).join(", ") : "Whole sale"}</p>
                    {request.decisionNote ? <p className="truncate text-muted-foreground">{request.decisionNote}</p> : null}
                  </div>
                  <span className={cn("shrink-0 font-semibold capitalize", STATUS_STYLE[request.status])}>{request.status.toLowerCase()}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}