"use client";

import { useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { money } from "@/components/merchant/ops-ui";
import { useReturnItems } from "@/lib/hooks/use-returns";
import { estimateReturn, remainingUnits } from "@/lib/returns";
import type { ReturnableSale } from "@/lib/returns";
import { cn } from "@/lib/utils";

interface Props {
  sale: ReturnableSale & { id: string; items: (ReturnableSale["items"][number] & { name: string; unitPrice: number })[] };
  currency: string;
  customerName?: string | null
  onDone: () => void;
}

export function ReturnItems({ sale, currency, customerName, onDone }: Props) {
  const submit = useReturnItems();
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [restock, setRestock] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toCredit, setToCredit] = useState(false);

  const estimate = useMemo(() => estimateReturn(sale, picked), [sale, picked]);

  function change(itemId: string, delta: number, max: number) {
    setPicked((current) => ({ ...current, [itemId]: Math.max(0, Math.min(max, (current[itemId] ?? 0) + delta)) }));
  }

  async function confirm() {
    setError(null);
    const items = Object.entries(picked).filter(([, quantity]) => quantity > 0).map(([itemId, quantity]) => ({ itemId, quantity }));
    if (!window.confirm(`Return ${estimate.count} item${estimate.count === 1 ? "" : "s"} and refund ${money(currency, estimate.amount)}?`)) return;
    try {
        await submit.mutateAsync({ saleId: sale.id, items, restock, refundTo: toCredit ? "CREDIT" : "ORIGINAL" });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't process the return.");
    }
  }

    // function cn(arg0: string, arg1: string | boolean): string | undefined {
    //     throw new Error("Function not implemented.");
    // }

  return (
    <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
      <p className="text-sm font-semibold">Return items</p>
      <div className="divide-y rounded-lg border bg-background">
        {sale.items.map((rawItem) => {
          const item = rawItem as ReturnableSale["items"][number] & { name: string; unitPrice: number };
          const max = remainingUnits(item);
          const value = picked[item.id] ?? 0;
          return (
            <div key={item.id} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{item.name}</p>
                <p className="text-xs text-muted-foreground">{max > 0 ? `${max} of ${item.quantity} can be returned` : "Fully returned"} · {money(currency, item.unitPrice)} each</p>
              </div>
              {max > 0 ? (
                <div className="flex items-center rounded-lg bg-muted">
                  <button type="button" aria-label="Fewer" disabled={value === 0} onClick={() => change(item.id, -1, max)} className="flex h-8 w-8 items-center justify-center disabled:opacity-30"><Minus className="h-3.5 w-3.5" /></button>
                  <span className="w-7 text-center text-sm font-semibold tabular-nums">{value}</span>
                  <button type="button" aria-label="More" disabled={value >= max} onClick={() => change(item.id, 1, max)} className="flex h-8 w-8 items-center justify-center disabled:opacity-30"><Plus className="h-3.5 w-3.5" /></button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={restock} onChange={(event) => setRestock(event.target.checked)} /> <span>Put the items back in stock. Untick if they're damaged.</span></label>
      
      <label className={cn("flex items-start gap-2 text-sm", !customerName && "opacity-50")}>
        <input type="checkbox" className="mt-1" disabled={!customerName} checked={toCredit} onChange={(event) => setToCredit(event.target.checked)} />
        <span>Refund to store credit{customerName ? ` for ${customerName}` : ". Needs a customer on the sale."} The money stays in your till.</span>
      </label>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Refund{estimate.completes ? " (rest of the sale)" : ""}</span>
        <span className="text-lg font-bold">{money(currency, estimate.amount)}</span>
      </div>    
      <p className="text-[11px] text-muted-foreground">Paid back the way the customer paid, with any discount applied in proportion. Loyalty points are adjusted for you.</p>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      <Button className="w-full" disabled={estimate.count === 0 || submit.isPending} onClick={confirm}>Refund {estimate.count > 0 ? money(currency, estimate.amount) : ""}</Button>
    </div>
  );
}