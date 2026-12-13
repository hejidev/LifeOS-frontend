"use client";

import { AlertTriangle, Archive, ArrowUpDown, Clock, Package, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TONE_CLASS, expiryText, expiryTone } from "@/lib/expiry";
import { initials, tileBackground } from "@/lib/pos/helpers";
import { cn } from "@/lib/utils";

export interface ProductLike {
  id: string;
  name: string;
  sku?: string;
  barcode?: string;
  category?: string;
  price: number;
  cost?: number;
  stock: number;
  lowStockAt: number;
  imageUrl?: string;
}

export interface ExpiryInfo {
  days: number;
  units: number;
}

interface Props {
  product: ProductLike;
  currency: string;
  expiry?: ExpiryInfo;
  onEdit: () => void;
  onAdjust: () => void;
  onArchive: () => void;
}

const marginOf = (product: ProductLike) => (product.cost && product.price > 0 ? Math.round(((product.price - product.cost) / product.price) * 100) : null);

export function ExpiryChip({ expiry, className }: { expiry: ExpiryInfo; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold", TONE_CLASS[expiryTone(expiry.days)], className)}>
      <Clock className="h-3 w-3" />
      {expiryText(expiry.days)}
    </span>
  );
}

function StockMeter({ product }: { product: ProductLike }) {
  const percent = Math.min(100, Math.round((product.stock / Math.max(product.lowStockAt * 4, 8)) * 100));
  const tint = product.stock <= 0 ? "bg-red-500" : product.stock <= product.lowStockAt ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
      <div className={cn("h-full rounded-full transition-all", tint)} style={{ width: `${product.stock <= 0 ? 0 : Math.max(6, percent)}%` }} />
    </div>
  );
}

export function ProductCard({ product, currency, expiry, onEdit, onAdjust, onArchive }: Props) {
  const out = product.stock <= 0;
  const low = !out && product.stock <= product.lowStockAt;
  const margin = marginOf(product);

  return (
    <div className="group flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-xl">
      <button type="button" onClick={onEdit} className="relative block h-36 w-full overflow-hidden text-left">
        {product.imageUrl ? (
          <img src={product.imageUrl} alt="" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-4xl font-bold text-white/80" style={{ background: tileBackground(product.name) }}>{initials(product.name)}</div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
        <div className="absolute left-2 top-2 flex flex-wrap gap-1">
          {out ? <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold text-white">OUT OF STOCK</span> : null}
          {low ? <span className="flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white"><AlertTriangle className="h-3 w-3" />LOW</span> : null}
        </div>
        {expiry ? <ExpiryChip expiry={expiry} className="absolute right-2 top-2 bg-background/90 backdrop-blur" /> : null}
        {product.category ? <span className="absolute bottom-2 left-2 rounded-full bg-black/50 px-2 py-0.5 text-[10px] font-medium capitalize text-white backdrop-blur">{product.category}</span> : null}
      </button>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{product.name}</p>
          <p className="truncate text-[11px] text-muted-foreground">{product.sku ? `SKU ${product.sku}` : product.barcode ? `Barcode ${product.barcode}` : "No SKU or barcode"}</p>
        </div>

        <div className="flex items-end justify-between gap-2">
          <p className="text-xl font-bold tabular-nums">{currency} {product.price.toLocaleString()}</p>
          {margin !== null ? <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-semibold", margin < 0 ? "bg-red-500/10 text-red-600" : "bg-emerald-500/10 text-emerald-600")}>{margin}% margin</span> : null}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">In stock</span>
            <span className={cn("font-bold tabular-nums", out && "text-red-500", low && "text-amber-500")}>{product.stock}</span>
          </div>
          <StockMeter product={product} />
          {expiry && expiry.days <= 60 ? <p className="text-[11px] text-muted-foreground">{expiry.units} unit{expiry.units === 1 ? "" : "s"} in the soonest batch</p> : null}
        </div>

        <div className="mt-auto flex items-center gap-2 border-t pt-3">
          <Button size="sm" variant="outline" className="h-8 flex-1 text-xs" onClick={onEdit}><Pencil className="mr-1.5 h-3 w-3" /> Edit</Button>
          <Button size="icon" variant="ghost" className="h-8 w-8" title="Adjust stock" onClick={onAdjust}><ArrowUpDown className="h-3.5 w-3.5" /></Button>
          <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive" title="Archive" onClick={onArchive}><Archive className="h-3.5 w-3.5" /></Button>
        </div>
      </div>
    </div>
  );
}

export function ProductRow({ product, currency, expiry, onEdit, onAdjust, onArchive }: Props) {
  const out = product.stock <= 0;
  const low = !out && product.stock <= product.lowStockAt;
  const margin = marginOf(product);
  return (
    <tr className="border-b last:border-0 hover:bg-muted/40">
      <td className="px-4 py-2.5">
        <button type="button" onClick={onEdit} className="flex items-center gap-3 text-left">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted/40">
            {product.imageUrl ? <img src={product.imageUrl} alt="" className="h-full w-full object-cover" /> : <Package className="h-4 w-4 text-muted-foreground/40" />}
          </div>
          <div className="min-w-0"><p className="truncate text-sm font-medium">{product.name}</p><p className="truncate text-[11px] text-muted-foreground">{product.sku ?? product.barcode ?? "No code"}</p></div>
        </button>
      </td>
      <td className="px-4 py-2.5 text-sm capitalize text-muted-foreground">{product.category ?? "-"}</td>
      <td className="px-4 py-2.5 text-right text-sm font-semibold tabular-nums">{currency} {product.price.toLocaleString()}</td>
      <td className="px-4 py-2.5 text-right text-sm tabular-nums text-muted-foreground">{margin !== null ? `${margin}%` : "-"}</td>
      <td className={cn("px-4 py-2.5 text-right text-sm font-bold tabular-nums", out && "text-red-500", low && "text-amber-500")}>{product.stock}</td>
      <td className="px-4 py-2.5">{expiry ? <ExpiryChip expiry={expiry} /> : <span className="text-xs text-muted-foreground">-</span>}</td>
      <td className="px-4 py-2.5">
        <div className="flex justify-end gap-1">
          <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onEdit}><Pencil className="h-3.5 w-3.5" /></Button>
          <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onAdjust}><ArrowUpDown className="h-3.5 w-3.5" /></Button>
          <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={onArchive}><Archive className="h-3.5 w-3.5" /></Button>
        </div>
      </td>
    </tr>
  );
}