"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Empty } from "@/components/merchant/ops-ui";
import { ALERT_STEPS, TONE_CLASS, expiryText, expiryTone, formatDay } from "@/lib/expiry";
import { useDeleteBatch, useProductBatches, useReceiveBatch, useUpdateBatch } from "@/lib/hooks/use-inventory";
import { useStoreContext } from "@/lib/context/store-context";
import { cn } from "@/lib/utils";

export function BatchesPanel({ productId }: { productId: string }) {
  const { currentStoreId } = useStoreContext();
  const { data, isLoading } = useProductBatches(productId);
  const receive = useReceiveBatch();
  const update = useUpdateBatch();
  const remove = useDeleteBatch();

  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ quantity: "", manufacturedAt: "", expiresAt: "", code: "" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [edit, setEdit] = useState({ manufacturedAt: "", expiresAt: "" });
  const [error, setError] = useState<string | null>(null);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await receive.mutateAsync({
        productId,
        storeId: currentStoreId,
        quantity: parseInt(form.quantity, 10),
        manufacturedAt: form.manufacturedAt || undefined,
        expiresAt: form.expiresAt || undefined,
        code: form.code.trim() || undefined,
        receive: true,
      });
      setForm({ quantity: "", manufacturedAt: "", expiresAt: "", code: "" });
      setAdding(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add the batch.");
    }
  }

  async function saveEdit(id: string) {
    setError(null);
    try {
      await update.mutateAsync({ id, data: { manufacturedAt: edit.manufacturedAt || null, expiresAt: edit.expiresAt || null } });
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the dates.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs text-muted-foreground">Each delivery can carry its own dates. "Left" assumes you sell the oldest batch first.</p>
        <Button size="sm" onClick={() => setAdding((value) => !value)}><Plus className="mr-1.5 h-3.5 w-3.5" /> Receive a batch</Button>
      </div>

      {adding ? (
        <form onSubmit={add} className="space-y-3 rounded-xl border bg-muted/30 p-4">
          <p className="text-xs text-muted-foreground">This adds the quantity to your stock and records the dates.</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label className="text-xs">Quantity</Label><Input inputMode="numeric" value={form.quantity} onChange={(event) => setForm((f) => ({ ...f, quantity: event.target.value.replace(/\D/g, "") }))} required /></div>
            <div className="space-y-1"><Label className="text-xs">Batch code (optional)</Label><Input value={form.code} maxLength={40} onChange={(event) => setForm((f) => ({ ...f, code: event.target.value }))} /></div>
            <div className="space-y-1"><Label className="text-xs">Manufacturing date</Label><Input type="date" value={form.manufacturedAt} onChange={(event) => setForm((f) => ({ ...f, manufacturedAt: event.target.value }))} /></div>
            <div className="space-y-1"><Label className="text-xs">Expiry date</Label><Input type="date" value={form.expiresAt} min={form.manufacturedAt || undefined} onChange={(event) => setForm((f) => ({ ...f, expiresAt: event.target.value }))} /></div>
          </div>
          {form.expiresAt ? <p className="text-[11px] text-muted-foreground">You'll be notified {ALERT_STEPS.map((step) => step.label.toLowerCase()).join(", ")}.</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setAdding(false)}>Cancel</Button>
            <Button type="submit" size="sm" disabled={receive.isPending || !form.quantity}>Add batch</Button>
          </div>
        </form>
      ) : null}

      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading...</p>
      ) : (data ?? []).length === 0 ? (
        <Empty>No batches yet. Add one to track expiry dates.</Empty>
      ) : (
        <div className="divide-y overflow-hidden rounded-xl border">
          {data!.map((batch) => (
            <div key={batch.id} className={cn("space-y-2 px-4 py-3", batch.remaining === 0 && "opacity-50")}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">{batch.code ?? "Batch"}</span>
                <span className="text-xs text-muted-foreground">{batch.quantity} received · ~{batch.remaining} left</span>
                {batch.daysLeft !== null ? <span className={cn("ml-auto rounded-full border px-2 py-0.5 text-[10px] font-semibold", TONE_CLASS[expiryTone(batch.daysLeft)])}>{expiryText(batch.daysLeft)}</span> : null}
              </div>
              {editingId === batch.id ? (
                <div className="flex flex-wrap items-end gap-2">
                  <div className="space-y-1"><Label className="text-[11px]">Made</Label><Input type="date" className="h-8" value={edit.manufacturedAt} onChange={(event) => setEdit((e) => ({ ...e, manufacturedAt: event.target.value }))} /></div>
                  <div className="space-y-1"><Label className="text-[11px]">Expires</Label><Input type="date" className="h-8" value={edit.expiresAt} onChange={(event) => setEdit((e) => ({ ...e, expiresAt: event.target.value }))} /></div>
                  <Button size="sm" disabled={update.isPending} onClick={() => saveEdit(batch.id)}>Save</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>Cancel</Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>Made: {batch.manufacturedAt ? formatDay(batch.manufacturedAt) : "not set"}</span>
                  <span>Expires: {batch.expiresAt ? formatDay(batch.expiresAt) : "not set"}</span>
                  <div className="ml-auto flex gap-1">
                    <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setEditingId(batch.id); setEdit({ manufacturedAt: batch.manufacturedAt ?? "", expiresAt: batch.expiresAt ?? "" }); }}>Edit dates</Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" title="Remove this batch record" disabled={remove.isPending} onClick={() => window.confirm("Remove this batch record? Your stock count doesn't change.") && remove.mutate(batch.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}