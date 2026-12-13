"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Empty, PageHeader, Pill, money, when } from "@/components/merchant/ops-ui";
import { useBizProfile } from "@/lib/hooks/use-life-data";
import { useApproveRefund, useDeclineRefund, useRefundRequests } from "@/lib/hooks/use-refund-requests";
import type { RefundRequestRow } from "@/lib/hooks/use-refund-requests";

const TONES = { PENDING: "warning", APPROVED: "success", DECLINED: "danger", CANCELLED: "neutral" } as const;

export default function RefundsPage() {
  const { data: profile } = useBizProfile();
  const requests = useRefundRequests();
  const approve = useApproveRefund();
  const decline = useDeclineRefund();
  const currency: string = profile?.currency ?? "NGN";

  const [tab, setTab] = useState<"pending" | "history">("pending");
  const [target, setTarget] = useState<RefundRequestRow | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [approving, setApproving] = useState<RefundRequestRow | null>(null);

  const rows = (requests.data ?? []).filter((row) => (tab === "pending" ? row.status === "PENDING" : row.status !== "PENDING"));
  const pendingCount = (requests.data ?? []).filter((row) => row.status === "PENDING").length;

  async function onApprove(refundTo: "ORIGINAL" | "CREDIT") {
    if (!approving) return;
    setError(null);
    try {
      await approve.mutateAsync({ id: approving.id, refundTo });
      setApproving(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't approve this refund.");
      setApproving(null);
    }
  }

  async function onDecline(event: React.FormEvent) {
    event.preventDefault();
    if (!target) return;
    setError(null);
    try {
      await decline.mutateAsync({ id: target.id, note: note.trim() || undefined });
      setTarget(null);
      setNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't decline this request.");
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader icon={RotateCcw} title="Refund requests" subtitle="Staff can't refund on their own. You approve every one." />

      <Tabs value={tab} onValueChange={(value) => setTab(value as "pending" | "history")}>
        <TabsList>
          <TabsTrigger value="pending">Waiting{pendingCount > 0 ? ` (${pendingCount})` : ""}</TabsTrigger>
          <TabsTrigger value="history">Last 30 days</TabsTrigger>
        </TabsList>
      </Tabs>

      {error ? <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}

      <Card>
        <CardContent className="p-0">
          {requests.isLoading ? (
            <div className="space-y-2 p-4">{Array.from({ length: 3 }).map((_, index) => <Skeleton key={index} className="h-16 w-full" />)}</div>
          ) : rows.length === 0 ? (
            <Empty>{tab === "pending" ? "No refund requests waiting." : "Nothing decided in the last 30 days."}</Empty>
          ) : (
            <div className="divide-y">
              {rows.map((row) => (
                <div key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold">{row.receiptNumber}</span>
                      <Pill tone={TONES[row.status]}>{row.status.toLowerCase()}</Pill>
                    </div>
                    <p className="text-xs text-muted-foreground">{row.requestedByName} · {when(row.createdAt)}</p>
                    <p className="text-sm">"{row.reason}"</p>
                    <p className="text-xs text-muted-foreground">
                      {row.items ? `Returning ${row.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}${row.restock ? "" : " (damaged, not restocked)"}` : "Whole sale"}
                    </p>
                    {row.status !== "PENDING" ? (
                      <p className="text-[11px] text-muted-foreground">
                        {row.status === "APPROVED" ? "Approved" : row.status === "DECLINED" ? "Declined" : "Closed"} by {row.decidedByName ?? "the owner"}{row.decisionNote ? ` · ${row.decisionNote}` : ""}
                      </p>
                    ) : null}
                  </div>
                  <span className="text-base font-bold tabular-nums">{money(currency, row.amount)}</span>
                  {row.status === "PENDING" ? (
                    <div className="flex gap-2">
                      <Button size="sm" disabled={approve.isPending} onClick={() => setApproving(row)}>Approve refund</Button>
                      <Button size="sm" variant="outline" onClick={() => { setTarget(row); setNote(""); setError(null); }}>Decline</Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!target} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Decline this refund?</DialogTitle></DialogHeader>
          <form onSubmit={onDecline} className="space-y-3">
            <p className="text-sm text-muted-foreground">{target?.receiptNumber} · {target ? money(currency, target.amount) : null} requested by {target?.requestedByName}</p>
            <Input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Tell them why (optional)" maxLength={200} autoFocus />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setTarget(null)}>Cancel</Button>
              <Button type="submit" variant="destructive" disabled={decline.isPending}>Decline</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!approving} onOpenChange={(open) => !open && setApproving(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Refund {approving?.receiptNumber}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{approving ? money(currency, approving.amount) : ""} for {approving?.requestedByName}'s request. How should it be paid back?</p>
            <Button className="w-full" disabled={approve.isPending} onClick={() => onApprove("ORIGINAL")}>Back to the original payment</Button>
            <Button className="w-full" variant="outline" disabled={approve.isPending} onClick={() => onApprove("CREDIT")}>Store credit (sale needs a customer)</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}