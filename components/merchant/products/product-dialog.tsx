"use client";

import { useEffect, useMemo, useState } from "react";
import { Bell, Camera, ImageIcon, Loader2, Package, RotateCcw, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CameraBarcodeScanner } from "@/components/merchant/camera-barcode-scanner";
import { StockHistoryList } from "@/components/merchant/stock-adjust-dialog";
import { BatchesPanel } from "@/components/merchant/products/batches-panel";
import { ALERT_STEPS, daysFromToday, expiryText, expiryTone, TONE_CLASS } from "@/lib/expiry";
import { useCreateProduct, useUpdateProduct, useUploadProductImage } from "@/lib/hooks/use-life-data";
import { useReceiveBatch } from "@/lib/hooks/use-inventory";
import { useStoreContext } from "@/lib/context/store-context";
import { initials, tileBackground } from "@/lib/pos/helpers";
import { cn } from "@/lib/utils";

const EMPTY = { name: "", sku: "", barcode: "", category: "", price: "", cost: "", stock: "0", lowStockAt: "3", imageUrl: "", manufacturedAt: "", expiresAt: "" };
type Tab = "details" | "batches" | "history";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: any | null;
  initialBarcode?: string;
  categories: string[];
  currency: string;
}

export function ProductDialog({ open, onOpenChange, product, initialBarcode, categories, currency }: Props) {
  const create = useCreateProduct();
  const update = useUpdateProduct();
  const upload = useUploadProductImage();
  const receiveBatch = useReceiveBatch();
  const { currentStoreId } = useStoreContext();

  const [form, setForm] = useState(EMPTY);
  const [tab, setTab] = useState<Tab>("details");
  const [uploading, setUploading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab("details");
    setError(null);
    setForm(
      product
        ? { ...EMPTY, name: product.name, sku: product.sku ?? "", barcode: product.barcode ?? "", category: product.category ?? "", price: String(product.price), cost: product.cost ? String(product.cost) : "", stock: String(product.stock), lowStockAt: String(product.lowStockAt), imageUrl: product.imageUrl ?? "" }
        : { ...EMPTY, barcode: initialBarcode ?? "" }
    );
  }, [open, product, initialBarcode]);

  const set = (key: keyof typeof EMPTY) => (event: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: event.target.value }));

  const price = parseFloat(form.price);
  const cost = parseFloat(form.cost);
  const margin = price > 0 && cost >= 0 && form.cost !== "" ? { percent: Math.round(((price - cost) / price) * 100), profit: price - cost } : null;
  const days = form.expiresAt ? daysFromToday(form.expiresAt) : null;
  const saving = create.isPending || update.isPending || receiveBatch.isPending;

  const suggestions = useMemo(() => categories.filter((name) => name.toLowerCase().includes(form.category.toLowerCase()) && name.toLowerCase() !== form.category.toLowerCase()).slice(0, 6), [categories, form.category]);

  function onImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    upload.mutate(file, {
      onSuccess: (data: any) => {
        setForm((f) => ({ ...f, imageUrl: data.url }));
        setUploading(false);
      },
      onError: () => setUploading(false),
    });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const stock = parseInt(form.stock, 10) || 0;
    if (!product && (form.manufacturedAt || form.expiresAt)) {
      if (stock < 1) return setError("Add starting stock to track dates, or receive a batch after saving.");
      if (form.manufacturedAt && form.expiresAt && form.expiresAt < form.manufacturedAt) return setError("The expiry date is before the manufacturing date.");
    }

    const payload = {
      name: form.name.trim(),
      sku: form.sku || undefined,
      barcode: form.barcode || undefined,
      category: form.category || undefined,
      price,
      cost: form.cost ? cost : undefined,
      lowStockAt: parseInt(form.lowStockAt, 10) || 3,
      imageUrl: form.imageUrl || undefined,
    };

    try {
      if (product) {
        await update.mutateAsync({ id: product.id, data: payload });
      } else {
        const created: any = await create.mutateAsync({ ...payload, stock });
        const id = created?.product?.id ?? created?.id;
        if (id && (form.manufacturedAt || form.expiresAt) && stock > 0) {
          try {
            await receiveBatch.mutateAsync({ productId: id, storeId: currentStoreId, quantity: stock, manufacturedAt: form.manufacturedAt || undefined, expiresAt: form.expiresAt || undefined, receive: false });
          } catch {
            window.alert("The product was saved, but its dates weren't. Open it and add them under Expiry and batches.");
          }
        }
      }
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save this product.");
    }
  }

  const section = "space-y-3 rounded-xl border bg-card p-4";
  const heading = "text-xs font-semibold uppercase tracking-wide text-muted-foreground";

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[92vh] max-w-3xl lg:min-w-6xl overflow-y-auto p-0">
          <DialogHeader className="border-b px-6 py-4">
            <DialogTitle>{product ? `Edit ${product.name}` : "Add a product"}</DialogTitle>
          </DialogHeader>

          {product ? (
            <div className="flex gap-1 border-b px-6 pt-2">
              {([["details", "Details"], ["batches", "Expiry and batches"], ["history", "Stock history"]] as const).map(([key, label]) => (
                <button key={key} type="button" onClick={() => setTab(key)} className={cn("border-b-2 px-3 py-2 text-sm font-medium", tab === key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>{label}</button>
              ))}
            </div>
          ) : null}

          {tab === "batches" && product ? <div className="p-6"><BatchesPanel productId={product.id} /></div> : null}
          {tab === "history" && product ? <div className="p-6"><StockHistoryList productId={product.id} /></div> : null}

          {tab === "details" ? (
            <form onSubmit={submit} className="grid gap-6 p-6 lg:grid-cols-[1fr_16rem]">
              <div className="space-y-4">
                <div className={section}>
                  <p className={heading}>Basics</p>
                  <div className="flex items-center gap-3">
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted/40">
                      {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : form.imageUrl ? <img src={form.imageUrl} alt="" className="h-full w-full object-cover" /> : <ImageIcon className="h-5 w-5 text-muted-foreground/40" />}
                    </div>
                    <label>
                      <input type="file" accept="image/*" className="hidden" onChange={onImage} />
                      <span className="inline-flex h-9 cursor-pointer items-center rounded-lg border bg-background px-3 text-xs hover:bg-muted/50">{form.imageUrl ? "Change image" : "Upload image"}</span>
                    </label>
                  </div>
                  <div className="space-y-1"><Label className="text-xs">Product name</Label><Input value={form.name} onChange={set("name")} placeholder="e.g. Peak Milk 400g" required /></div>
                  <div className="space-y-1">
                    <Label className="text-xs">Category</Label>
                    <Input value={form.category} onChange={set("category")} placeholder="e.g. Dairy" />
                    {suggestions.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {suggestions.map((name) => <button key={name} type="button" onClick={() => setForm((f) => ({ ...f, category: name }))} className="rounded-full border px-2.5 py-0.5 text-xs capitalize text-muted-foreground hover:bg-muted">{name}</button>)}
                      </div>
                    ) : null}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1"><Label className="text-xs">SKU (optional)</Label><Input value={form.sku} onChange={set("sku")} /></div>
                    <div className="space-y-1">
                      <Label className="text-xs">Barcode (optional)</Label>
                      <div className="flex gap-1.5">
                        <Input value={form.barcode} onChange={set("barcode")} placeholder="Scan or type" />
                        <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={() => setScanning(true)}><Camera className="h-4 w-4" /></Button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className={section}>
                  <p className={heading}>Pricing</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1"><Label className="text-xs">Selling price ({currency})</Label><Input type="number" step="0.01" min="0" value={form.price} onChange={set("price")} required /></div>
                    <div className="space-y-1"><Label className="text-xs">Cost price ({currency}, optional)</Label><Input type="number" step="0.01" min="0" value={form.cost} onChange={set("cost")} /></div>
                  </div>
                  {margin ? (
                    <p className={cn("flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium", margin.percent < 0 ? "bg-red-500/10 text-red-600" : "bg-emerald-500/10 text-emerald-600")}>
                      {margin.percent < 0 ? <TrendingDown className="h-4 w-4" /> : <TrendingUp className="h-4 w-4" />}
                      {margin.percent < 0 ? "Selling below cost" : `${margin.percent}% margin`} · {currency} {margin.profit.toLocaleString()} per unit
                    </p>
                  ) : null}
                </div>

                <div className={section}>
                  <p className={heading}>Stock</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {product ? (
                      <div className="space-y-1"><Label className="text-xs">In stock here</Label><div className="flex h-10 items-center rounded-lg border px-3 text-sm font-semibold">{product.stock}</div><p className="text-[11px] text-muted-foreground">Change it from Adjust stock, or receive a batch.</p></div>
                    ) : (
                      <div className="space-y-1"><Label className="text-xs">Starting stock</Label><Input type="number" min="0" value={form.stock} onChange={set("stock")} /></div>
                    )}
                    <div className="space-y-1"><Label className="text-xs">Alert me at or below</Label><Input type="number" min="0" value={form.lowStockAt} onChange={set("lowStockAt")} /></div>
                  </div>
                </div>

                {!product ? (
                  <div className={section}>
                    <p className={heading}>Dates (optional)</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1"><Label className="text-xs">Manufacturing date</Label><Input type="date" value={form.manufacturedAt} max={form.expiresAt || undefined} onChange={set("manufacturedAt")} /></div>
                      <div className="space-y-1"><Label className="text-xs">Expiry date</Label><Input type="date" value={form.expiresAt} min={form.manufacturedAt || undefined} onChange={set("expiresAt")} /></div>
                    </div>
                    {days !== null ? <p className={cn("inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold", TONE_CLASS[expiryTone(days)])}>{expiryText(days)}</p> : null}
                    <div className="flex items-start gap-2 rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
                      <Bell className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                      <p>With an expiry date you'll be notified {ALERT_STEPS.map((step) => step.label.toLowerCase()).join(", ")}, and again if it passes. The dates apply to the starting stock. Later deliveries get their own dates under Expiry and batches.</p>
                    </div>
                  </div>
                ) : null}

                {error ? <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                  <Button type="submit" disabled={saving || uploading} className="min-w-36">
                    {saving ? <span className="flex items-center gap-2"><RotateCcw className="h-4 w-4 animate-spin" /> Saving...</span> : product ? "Save changes" : "Add product"}
                  </Button>
                </div>
              </div>

              <div className="hidden lg:block">
                <div className="sticky top-0 space-y-2">
                  <p className={heading}>Preview</p>
                  <div className="overflow-hidden rounded-2xl border bg-card shadow-md">
                    <div className="flex h-32 items-center justify-center overflow-hidden">
                      {form.imageUrl ? <img src={form.imageUrl} alt="" className="h-full w-full object-cover" /> : form.name ? <div className="flex h-full w-full items-center justify-center text-3xl font-bold text-white/80" style={{ background: tileBackground(form.name) }}>{initials(form.name)}</div> : <Package className="h-8 w-8 text-muted-foreground/30" />}
                    </div>
                    <div className="space-y-1 p-3">
                      <p className="truncate text-sm font-semibold">{form.name || "Product name"}</p>
                      <p className="text-[11px] capitalize text-muted-foreground">{form.category || "No category"}</p>
                      <p className="text-lg font-bold">{currency} {Number.isFinite(price) ? price.toLocaleString() : "0"}</p>
                      <p className="text-xs text-muted-foreground">{product ? product.stock : form.stock || 0} in stock</p>
                    </div>
                  </div>
                </div>
              </div>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <CameraBarcodeScanner open={scanning} onOpenChange={setScanning} onDetect={(code) => { setScanning(false); setForm((f) => ({ ...f, barcode: code })); }} />
    </>
  );
}