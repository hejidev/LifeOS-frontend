"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Camera, Clock, Download, LayoutGrid, List, Package, PackageX, Plus, Search, Upload, Wallet, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { BulkProductImport } from "@/components/merchant/bulk-product-import";
import { CameraBarcodeScanner } from "@/components/merchant/camera-barcode-scanner";
import { StockAdjustDialog } from "@/components/merchant/stock-adjust-dialog";
import { ProductCard, ProductRow } from "@/components/merchant/products/product-card";
import type { ExpiryInfo } from "@/components/merchant/products/product-card";
import { ProductDialog } from "@/components/merchant/products/product-dialog";
import { useBusinessProducts, useBusinessProfile, useDeleteProduct, useExportProducts, useLookupProductByBarcode } from "@/lib/hooks/use-life-data";
import { useExpiry } from "@/lib/hooks/use-inventory";
import { usePersisted } from "@/lib/pos/hooks";
import { cn } from "@/lib/utils";

type Filter = "all" | "low" | "out" | "expiring" | "expired";
type Sort = "name" | "price" | "stock" | "expiry";
interface Prefs {
  view: "grid" | "table";
  sort: Sort;
}

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "low", label: "Low stock" },
  { key: "out", label: "Out of stock" },
  { key: "expiring", label: "Expiring" },
  { key: "expired", label: "Expired" },
];

function Stat({ icon: Icon, label, value, hint, tone, onClick }: { icon: typeof Package; label: string; value: string; hint?: string; tone?: "danger" | "warning" | "primary"; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick} className={cn("flex items-center gap-3 rounded-2xl border bg-card p-4 text-left transition-colors", onClick && "hover:border-primary/40")}>
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", tone === "danger" ? "bg-red-500/10 text-red-500" : tone === "warning" ? "bg-amber-500/10 text-amber-500" : "bg-primary/10 text-primary")}><Icon className="h-5 w-5" /></span>
      <span className="min-w-0">
        <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
        <span className="block truncate text-xl font-bold tabular-nums">{value}</span>
        {hint ? <span className="block truncate text-[11px] text-muted-foreground">{hint}</span> : null}
      </span>
    </button>
  );
}

export default function ProductsPage() {
  const { data: products = [], isLoading } = useBusinessProducts();
  const { data: profile } = useBusinessProfile();
  const expiry = useExpiry();
  const deleteProduct = useDeleteProduct();
  const lookupBarcode = useLookupProductByBarcode();
  const exportProducts = useExportProducts();
  const currency: string = (profile as any)?.currency ?? "NGN";

  const [prefs, setPrefs] = usePersisted<Prefs>("lifeos:products:prefs", { view: "grid", sort: "name" });
  const [filter, setFilter] = useState<Filter>("all");
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<{ key: number; product: any | null; barcode?: string } | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<{ id: string; name: string; stock: number } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("filter") === "expiring") setFilter("expiring");
  }, []);

  function flash(ok: boolean, text: string) {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 2400);
  }

  const list = products as any[];
  const expiryMap = useMemo(() => {
    const map = new Map<string, ExpiryInfo>();
    for (const row of expiry.data?.batches ?? []) {
      const current = map.get(row.productId);
      if (!current || row.daysLeft < current.days) map.set(row.productId, { days: row.daysLeft, units: row.remaining });
      else if (row.daysLeft === current.days) current.units += row.remaining;
    }
    return map;
  }, [expiry.data]);

  const categories = useMemo(() => [...new Set(list.map((product) => product.category).filter(Boolean) as string[])].sort(), [list]);

  const stats = useMemo(() => {
    let cost = 0;
    let retail = 0;
    let low = 0;
    let out = 0;
    for (const product of list) {
      retail += product.stock * product.price;
      if (product.cost) cost += product.stock * product.cost;
      if (product.stock <= 0) out += 1;
      else if (product.stock <= product.lowStockAt) low += 1;
    }
    return { cost, retail, low, out };
  }, [list]);

  const summary = expiry.data?.summary;
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const rows = list.filter((product) => {
      const info = expiryMap.get(product.id);
      if (filter === "low" && !(product.stock > 0 && product.stock <= product.lowStockAt)) return false;
      if (filter === "out" && product.stock > 0) return false;
      if (filter === "expiring" && !(info && info.days <= 60)) return false;
      if (filter === "expired" && !(info && info.days < 0)) return false;
      if (category !== "all" && product.category !== category) return false;
      return !needle || [product.name, product.category, product.sku, product.barcode].some((value) => (value ?? "").toLowerCase().includes(needle));
    });
    const by: Record<Sort, (a: any, b: any) => number> = {
      name: (a, b) => a.name.localeCompare(b.name),
      price: (a, b) => b.price - a.price,
      stock: (a, b) => a.stock - b.stock,
      expiry: (a, b) => (expiryMap.get(a.id)?.days ?? 9999) - (expiryMap.get(b.id)?.days ?? 9999),
    };
    return rows.sort(by[prefs.sort]);
  }, [list, expiryMap, filter, category, query, prefs.sort]);

  function archive(product: any) {
    if (window.confirm(`Archive "${product.name}"? It leaves your catalog and its barcode is freed. Past sales keep their records.`)) {
      deleteProduct.mutate(product.id, { onError: (err: any) => flash(false, err.message ?? "Couldn't archive this product") });
    }
  }

  function onScan(code: string) {
    setScanOpen(false);
    lookupBarcode.mutate(code, {
      onSuccess: (data: any) => {
        setDialog({ key: Date.now(), product: data.product });
        flash(true, `Found ${data.product.name}`);
      },
      onError: () => {
        setDialog({ key: Date.now(), product: null, barcode: code });
        flash(false, "No match. Starting a new product with this barcode.");
      },
    });
  }

  const urgent = (summary?.expired.batches ?? 0) + (summary?.d7.batches ?? 0);
  const compactMoney = (value: number) => `${currency} ${Math.round(value).toLocaleString()}`;

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-3xl border bg-gradient-to-br from-primary/15 via-violet-500/10 to-sky-500/10 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg"><Package className="h-6 w-6" /></div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Products</h1>
              <p className="text-sm text-muted-foreground">{list.length} product{list.length === 1 ? "" : "s"} · {compactMoney(stats.retail)} at selling price</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="bg-background/60" onClick={() => setScanOpen(true)}><Camera className="mr-1.5 h-4 w-4" /> Scan</Button>
            <Button variant="outline" size="sm" className="bg-background/60" onClick={() => setImportOpen(true)}><Upload className="mr-1.5 h-4 w-4" /> Import</Button>
            <Button variant="outline" size="sm" className="bg-background/60" disabled={exportProducts.isPending} onClick={() => exportProducts.mutate(undefined, { onError: (err: any) => flash(false, err.message ?? "Export failed") })}><Download className="mr-1.5 h-4 w-4" /> {exportProducts.isPending ? "Exporting..." : "Export"}</Button>
            <Button onClick={() => setDialog({ key: Date.now(), product: null })}><Plus className="mr-1.5 h-4 w-4" /> Add product</Button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat icon={Wallet} label="Stock value" value={compactMoney(stats.cost)} hint={`${compactMoney(stats.retail)} if all sold`} />
        <Stat icon={Package} label="Products" value={String(list.length)} hint={`${categories.length} categories`} />
        <Stat icon={AlertTriangle} label="Low stock" value={String(stats.low)} tone={stats.low > 0 ? "warning" : undefined} onClick={() => setFilter("low")} />
        <Stat icon={PackageX} label="Out of stock" value={String(stats.out)} tone={stats.out > 0 ? "danger" : undefined} onClick={() => setFilter("out")} />
        <Stat icon={Clock} label="Expiring in 30 days" value={`${summary?.d30.units ?? 0} units`} hint={`${summary?.d30.batches ?? 0} batch${summary?.d30.batches === 1 ? "" : "es"}`} tone={(summary?.d30.batches ?? 0) > 0 ? "warning" : undefined} onClick={() => setFilter("expiring")} />
      </div>

      {urgent > 0 ? (
        <button type="button" onClick={() => { setFilter("expiring"); setPrefs({ ...prefs, sort: "expiry" }); }} className="flex w-full items-center gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-left">
          <Clock className="h-5 w-5 shrink-0 text-red-500" />
          <span className="flex-1 text-sm">
            <span className="font-semibold">{summary!.expired.units > 0 ? `${summary!.expired.units} expired unit${summary!.expired.units === 1 ? "" : "s"}` : ""}{summary!.expired.units > 0 && summary!.d7.units > 0 ? " and " : ""}{summary!.d7.units > 0 ? `${summary!.d7.units} unit${summary!.d7.units === 1 ? "" : "s"} expiring within a week` : ""}</span>
            . Review them before they're sold or wasted.
          </span>
          <span className="text-xs font-semibold text-red-600">Review</span>
        </button>
      ) : null}

      <div className="space-y-3 rounded-2xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-60 flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, category, SKU or barcode" className="h-10 pl-9 pr-9" />
            {query ? <button type="button" aria-label="Clear" onClick={() => setQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"><X className="h-4 w-4" /></button> : null}
          </div>
          <select value={prefs.sort} onChange={(event) => setPrefs({ ...prefs, sort: event.target.value as Sort })} className="h-10 rounded-lg border bg-background px-3 text-sm" aria-label="Sort products">
            <option value="name">A to Z</option>
            <option value="price">Price, high first</option>
            <option value="stock">Lowest stock first</option>
            <option value="expiry">Expiring soonest</option>
          </select>
          <div className="flex rounded-lg border p-0.5">
            {([["grid", LayoutGrid], ["table", List]] as const).map(([view, Icon]) => (
              <button key={view} type="button" aria-label={`${view} view`} onClick={() => setPrefs({ ...prefs, view })} className={cn("flex h-9 w-9 items-center justify-center rounded-md", prefs.view === view ? "bg-primary text-primary-foreground" : "text-muted-foreground")}><Icon className="h-4 w-4" /></button>
            ))}
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {FILTERS.map((item) => (
            <button key={item.key} type="button" onClick={() => setFilter(item.key)} className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors", filter === item.key ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>{item.label}</button>
          ))}
          {categories.length > 0 ? <span className="mx-1 w-px shrink-0 bg-border" /> : null}
          {categories.length > 0 ? (
            <>
              <button type="button" onClick={() => setCategory("all")} className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium", category === "all" ? "border-primary/50 bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted")}>All categories</button>
              {categories.map((name) => <button key={name} type="button" onClick={() => setCategory(name)} className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium capitalize", category === name ? "border-primary/50 bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted")}>{name}</button>)}
            </>
          ) : null}
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 8 }).map((_, index) => <Skeleton key={index} className="h-72 rounded-2xl" />)}</div>
      ) : list.length === 0 ? (
        <div className="rounded-2xl border border-dashed py-20 text-center">
          <Package className="mx-auto mb-3 h-12 w-12 text-muted-foreground/30" />
          <p className="font-medium">No products yet</p>
          <p className="mb-4 text-sm text-muted-foreground">Add your first product, or import a spreadsheet.</p>
          <Button onClick={() => setDialog({ key: Date.now(), product: null })}><Plus className="mr-1.5 h-4 w-4" /> Add your first product</Button>
        </div>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed py-16 text-center text-sm text-muted-foreground">
          Nothing matches this view.
          <button type="button" className="ml-2 font-medium text-primary" onClick={() => { setFilter("all"); setCategory("all"); setQuery(""); }}>Clear filters</button>
        </div>
      ) : prefs.view === "grid" ? (
        <motion.div layout className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {shown.map((product) => (
            <ProductCard key={product.id} product={product} currency={currency} expiry={expiryMap.get(product.id)} onEdit={() => setDialog({ key: Date.now(), product })} onAdjust={() => setAdjustTarget({ id: product.id, name: product.name, stock: product.stock })} onArchive={() => archive(product)} />
          ))}
        </motion.div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[56rem] text-left">
            <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
              <tr><th className="px-4 py-2.5 font-medium">Product</th><th className="px-4 py-2.5 font-medium">Category</th><th className="px-4 py-2.5 text-right font-medium">Price</th><th className="px-4 py-2.5 text-right font-medium">Margin</th><th className="px-4 py-2.5 text-right font-medium">Stock</th><th className="px-4 py-2.5 font-medium">Expiry</th><th className="px-4 py-2.5" /></tr>
            </thead>
            <tbody>
              {shown.map((product) => (
                <ProductRow key={product.id} product={product} currency={currency} expiry={expiryMap.get(product.id)} onEdit={() => setDialog({ key: Date.now(), product })} onAdjust={() => setAdjustTarget({ id: product.id, name: product.name, stock: product.stock })} onArchive={() => archive(product)} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AnimatePresence>
        {toast ? (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} className={cn("fixed bottom-6 left-1/2 z-[100] -translate-x-1/2 rounded-full px-4 py-2 text-sm text-white shadow-lg", toast.ok ? "bg-emerald-500" : "bg-destructive")}>{toast.text}</motion.div>
        ) : null}
      </AnimatePresence>

      <ProductDialog key={dialog?.key ?? 0} open={!!dialog} onOpenChange={(open) => !open && setDialog(null)} product={dialog?.product ?? null} initialBarcode={dialog?.barcode} categories={categories} currency={currency} />
      <StockAdjustDialog product={adjustTarget} onOpenChange={(next) => !next && setAdjustTarget(null)} />
      <BulkProductImport open={importOpen} onClose={() => setImportOpen(false)} />
      <CameraBarcodeScanner open={scanOpen} onOpenChange={setScanOpen} onDetect={onScan} />
    </div>
  );
}