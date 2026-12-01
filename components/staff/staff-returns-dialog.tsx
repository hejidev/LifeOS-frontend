"use client";

import { useCallback, useEffect, useState } from "react";
import { RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { staffApi } from "@/lib/api/staff-client";
import { cn } from "@/lib/utils";

interface RecentSale {
  id: string;
  receiptNumber: string;
  total: number;
  customerName: string | null;
  createdAt: string;
  summary: string;
  hasPendingRequest: boolean;
}

interface MyRequest {
  id: string;
  receiptNumber: string;
  amount: number;
  reason: string;
  status: "PENDING" | "APPROVED" | "DECLINED" | "CANCELLED";
  decisionNote: string | null;
}

const STATUS_STYLE = { PENDING: "text-amber-600", APPROVED: "text-emerald-600", DECLINED: "text-destructive", CANCELLED: "text-muted-foreground" };

export function StaffReturnsDialog({ open, onOpenChange, currency, enabled }: { open: boolean; onOpenChange: (open: boolean) => void; currency: string; enabled: boolean }) {
  const [query, setQuery] = useState("");
  const [sales, setSales] = useState<RecentSale[]>([]);
  const [mine, setMine] = useState<MyRequest[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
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

  async function submit(saleId: string) {
    setBusy(true);
    setMessage(null);
    try {
      await staffApi.post("/staff-pos/refund-requests", { saleId, reason: reason.trim() }, options);
      setPicked(null);
      setReason("");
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
        <DialogHeader><DialogTitle className="flex items-center gap-2"><RotateCcw className="h-4 w-4 text-primary" /> Request a refund</DialogTitle></DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pt-1">
          <p className="text-xs text-muted-foreground">Only the owner can approve a refund. Find the sale, say why, and send it.</p>
          {!enabled ? <p className="rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-600">You need to be online to request a refund.</p> : null}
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
                  <span className="shrink-0 text-sm font-bold">{money(sale.total)}</span>
                </div>
                {sale.hasPendingRequest ? (
                  <p className="mt-2 text-xs font-medium text-amber-600">Waiting for the owner</p>
                ) : picked === sale.id ? (
                  <div className="mt-2 space-y-2">
                    <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Why is it being returned?" maxLength={200} autoFocus />
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" className="flex-1" onClick={() => setPicked(null)}>Cancel</Button>
                      <Button size="sm" className="flex-1" disabled={busy || reason.trim().length < 3 || !enabled} onClick={() => submit(sale.id)}>Send request</Button>
                    </div>
                  </div>
                ) : (
                  <Button size="sm" variant="outline" className="mt-2 w-full" disabled={!enabled} onClick={() => { setPicked(sale.id); setReason(""); }}>Request refund</Button>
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
                    <p className="truncate text-muted-foreground">{request.decisionNote ?? request.reason}</p>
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