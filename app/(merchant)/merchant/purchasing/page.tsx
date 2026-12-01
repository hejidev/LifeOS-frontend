"use client";

import { useMemo, useState } from "react";
import { PackagePlus, Plus, Search, Trash2, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Empty, PageHeader, Pill, money, when } from "@/components/merchant/ops-ui";
import { useBizProducts, useBizProfile } from "@/lib/hooks/use-life-data";
import {
  useCancelOrder, useCreateOrder, useCreateSupplier, useOrders, usePlaceOrder, useReceiveOrder, useSuppliers, useUpdateSupplier,
} from "@/lib/hooks/use-purchasing";
import type { PurchaseOrderRow, PurchaseStatus, SupplierRow } from "@/lib/hooks/use-purchasing";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<PurchaseStatus, "neutral" | "primary" | "warning" | "success" | "danger"> = {
  DRAFT: "neutral",
  ORDERED: "primary",
  PARTIAL: "warning",
  RECEIVED: "success",
  CANCELLED: "danger",
};
const FILTERS = ["all", "DRAFT", "ORDERED", "PARTIAL", "RECEIVED", "CANCELLED"];
const select = "flex h-10 w-full rounded-lg border bg-background px-3 text-sm";

interface Line {
  productId: string;
  name: string;
  quantity: string;
  unitCost: string;
}

function NewOrderDialog({ onClose, currency }: { onClose: () => void; currency: string }) {
  const products = useBizProducts(true);
  const suppliers = useSuppliers();
  const create = useCreateOrder();
  const [supplierId, setSupplierId] = useState("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  const catalog = products.data ?? [];
  const chosen = new Set(lines.map((line) => line.productId));
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? catalog.filter((product) => !chosen.has(product.id) && product.name.toLowerCase().includes(needle)).slice(0, 6) : [];
  }, [catalog, query, lines]);

  const total = lines.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitCost) || 0), 0);

  function add(product: { id: string; name: string; cost?: number }) {
    setLines((current) => [...current, { productId: product.id, name: product.name, quantity: "1", unitCost: product.cost != null ? String(product.cost) : "" }]);
    setQuery("");
  }

  function addLowStock() {
    const low = catalog.filter((product) => product.stock <= product.lowStockAt && !chosen.has(product.id));
    setLines((current) => [
      ...current,
      ...low.map((product) => ({ productId: product.id, name: product.name, quantity: String(Math.max(product.lowStockAt * 3 - product.stock, 1)), unitCost: product.cost != null ? String(product.cost) : "" })),
    ]);
  }

  const patch = (productId: string, change: Partial<Line>) => setLines((current) => current.map((line) => (line.productId === productId ? { ...line, ...change } : line)));

  async function submit(place: boolean) {
    setError(null);
    const items = lines.map((line) => ({ productId: line.productId, quantity: parseInt(line.quantity, 10), unitCost: Number(line.unitCost) }));
    if (items.some((item) => !item.quantity || item.quantity < 1 || !Number.isFinite(item.unitCost) || item.unitCost < 0)) return setError("Every line needs a quantity and a cost.");
    try {
      await create.mutateAsync({ supplierId: supplierId || undefined, note: note.trim() || undefined, place, items });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the order.");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>New purchase order</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Supplier (optional)</Label>
              <select className={select} value={supplierId} onChange={(event) => setSupplierId(event.target.value)}>
                <option value="">No supplier</option>
                {(suppliers.data ?? []).filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
            <div className="space-y-1"><Label>Note (optional)</Label><Input value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} /></div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-52 flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Add a product" className="pl-9" />
              </div>
              <Button type="button" variant="outline" onClick={addLowStock}>Add low stock items</Button>
            </div>
            {matches.length > 0 ? (
              <div className="divide-y rounded-lg border">
                {matches.map((product) => (
                  <button key={product.id} type="button" onClick={() => add(product)} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted">
                    <span>{product.name}</span>
                    <span className="text-xs text-muted-foreground">{product.stock} in stock</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {lines.length === 0 ? (
            <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">Search for a product, or add everything that's running low.</p>
          ) : (
            <div className="divide-y rounded-lg border">
              <div className="grid grid-cols-[1fr_5rem_7rem_2rem] gap-2 px-3 py-2 text-[11px] font-medium text-muted-foreground"><span>Product</span><span>Qty</span><span>Unit cost</span><span /></div>
              {lines.map((line) => (
                <div key={line.productId} className="grid grid-cols-[1fr_5rem_7rem_2rem] items-center gap-2 px-3 py-2">
                  <span className="truncate text-sm">{line.name}</span>
                  <Input inputMode="numeric" value={line.quantity} onChange={(event) => patch(line.productId, { quantity: event.target.value.replace(/\D/g, "") })} className="h-9" />
                  <Input inputMode="decimal" value={line.unitCost} onChange={(event) => patch(line.productId, { unitCost: event.target.value.replace(/[^0-9.]/g, "") })} className="h-9" />
                  <button type="button" aria-label="Remove" onClick={() => setLines((current) => current.filter((item) => item.productId !== line.productId))} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between border-t pt-3">
            <span className="text-sm text-muted-foreground">Order total</span>
            <span className="text-xl font-bold">{money(currency, total)}</span>
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button variant="outline" disabled={create.isPending || lines.length === 0} onClick={() => submit(false)}>Save as draft</Button>
            <Button disabled={create.isPending || lines.length === 0} onClick={() => submit(true)}>Place order</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function OrderDialog({ order, currency, onClose }: { order: PurchaseOrderRow; currency: string; onClose: () => void }) {
  const place = usePlaceOrder();
  const cancel = useCancelOrder();
  const receive = useReceiveOrder();
  const open = order.status === "ORDERED" || order.status === "PARTIAL";
  const [quantities, setQuantities] = useState<Record<string, string>>(() => Object.fromEntries(order.items.map((item) => [item.id, String(Math.max(item.quantity - item.received, 0))])));
  const [updateCost, setUpdateCost] = useState(true);
  const [recordExpense, setRecordExpense] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(task: () => Promise<unknown>) {
    setError(null);
    try {
      await task();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  const lines = order.items.map((item) => ({ itemId: item.id, quantity: parseInt(quantities[item.id] || "0", 10) || 0 }));

  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader><DialogTitle>{order.number}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Pill tone={STATUS_TONE[order.status]}>{order.status.toLowerCase()}</Pill>
            <span>{order.supplierName ?? "No supplier"} · created by {order.createdByName} · {when(order.createdAt)}</span>
          </div>
          {order.note ? <p className="text-sm text-muted-foreground">{order.note}</p> : null}

          <div className="divide-y rounded-lg border">
            {order.items.map((item) => (
              <div key={item.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{item.name}</p>
                  <p className="text-xs text-muted-foreground">{item.received} of {item.quantity} received · {money(currency, item.unitCost)} each</p>
                </div>
                {open && item.received < item.quantity ? (
                  <Input
                    inputMode="numeric"
                    aria-label={`Received quantity for ${item.name}`}
                    value={quantities[item.id] ?? ""}
                    onChange={(event) => setQuantities((current) => ({ ...current, [item.id]: event.target.value.replace(/\D/g, "") }))}
                    className="h-9 w-20"
                  />
                ) : (
                  <span className="text-sm font-medium">{money(currency, item.quantity * item.unitCost)}</span>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Order total</span><span className="font-bold">{money(currency, order.total)}</span></div>

          {open ? (
            <div className="space-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
              <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={updateCost} onChange={(event) => setUpdateCost(event.target.checked)} /> <span>Update each product's cost (weighted average with what you already hold)</span></label>
              <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={recordExpense} onChange={(event) => setRecordExpense(event.target.checked)} /> <span>Also record this as an Inventory expense. Leave it off if you already log purchases as expenses.</span></label>
            </div>
          ) : null}

          {error ? <p className="text-sm text-destructive">{error}</p> : null}

          <div className="flex flex-wrap justify-end gap-2">
            {order.status === "DRAFT" ? <Button disabled={place.isPending} onClick={() => act(() => place.mutateAsync(order.id))}>Place order</Button> : null}
            {open ? <Button disabled={receive.isPending || lines.every((line) => line.quantity === 0)} onClick={() => act(() => receive.mutateAsync({ id: order.id, data: { lines, updateCost, recordExpense } }))}><PackagePlus className="mr-1.5 h-4 w-4" /> Receive stock</Button> : null}
            {order.status === "DRAFT" || order.status === "ORDERED" ? (
              <Button variant="outline" className="text-destructive" disabled={cancel.isPending} onClick={() => window.confirm("Cancel this order?") && act(() => cancel.mutateAsync(order.id))}>Cancel order</Button>
            ) : null}
            {order.status === "PARTIAL" ? (
              <Button variant="outline" disabled={cancel.isPending} onClick={() => window.confirm("Close this order? What's still missing won't be expected.") && act(() => cancel.mutateAsync(order.id))}>Close as complete</Button>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SupplierDialog({ editing, onClose }: { editing: SupplierRow | null; onClose: () => void }) {
  const create = useCreateSupplier();
  const update = useUpdateSupplier();
  const [form, setForm] = useState({ name: editing?.name ?? "", phone: editing?.phone ?? "", email: editing?.email ?? "", notes: editing?.notes ?? "" });
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const data = { name: form.name.trim(), phone: form.phone.trim() || undefined, email: form.email.trim() || undefined, notes: form.notes.trim() || undefined };
      if (editing) await update.mutateAsync({ id: editing.id, data: { ...data, phone: data.phone ?? null, email: data.email ?? null, notes: data.notes ?? null } });
      else await create.mutateAsync(data);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the supplier.");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>{editing ? "Edit supplier" : "New supplier"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1"><Label>Name</Label><Input value={form.name} onChange={(event) => setForm((f) => ({ ...f, name: event.target.value }))} maxLength={120} required autoFocus /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label>Phone</Label><Input value={form.phone} onChange={(event) => setForm((f) => ({ ...f, phone: event.target.value }))} maxLength={32} /></div>
            <div className="space-y-1"><Label>Email</Label><Input type="email" value={form.email} onChange={(event) => setForm((f) => ({ ...f, email: event.target.value }))} /></div>
          </div>
          <div className="space-y-1"><Label>Notes</Label><Input value={form.notes} onChange={(event) => setForm((f) => ({ ...f, notes: event.target.value }))} maxLength={500} /></div>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={create.isPending || update.isPending || !form.name.trim()}>Save</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function PurchasingPage() {
  const { data: profile } = useBizProfile();
  const currency: string = profile?.currency ?? "NGN";
  const [tab, setTab] = useState<"orders" | "suppliers">("orders");
  const [status, setStatus] = useState("all");
  const orders = useOrders(status);
  const suppliers = useSuppliers();
  const update = useUpdateSupplier();
  const [newOrder, setNewOrder] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [supplierDialog, setSupplierDialog] = useState<{ id: number; editing: SupplierRow | null } | null>(null);

  const selected = (orders.data ?? []).find((order) => order.id === openId) ?? null;
  const awaiting = (orders.data ?? []).filter((order) => order.status === "ORDERED" || order.status === "PARTIAL");
  const awaitingValue = awaiting.reduce((sum, order) => sum + order.total, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        icon={Truck}
        title="Purchasing"
        subtitle={awaiting.length > 0 ? `${awaiting.length} order${awaiting.length === 1 ? "" : "s"} on the way · ${money(currency, awaitingValue)}` : "Order stock from suppliers and receive it into inventory"}
        actions={tab === "orders" ? <Button onClick={() => setNewOrder(true)}><Plus className="mr-1.5 h-4 w-4" /> New order</Button> : <Button onClick={() => setSupplierDialog({ id: Date.now(), editing: null })}><Plus className="mr-1.5 h-4 w-4" /> New supplier</Button>}
      />

      <Tabs value={tab} onValueChange={(value) => setTab(value as "orders" | "suppliers")}>
        <TabsList><TabsTrigger value="orders">Orders</TabsTrigger><TabsTrigger value="suppliers">Suppliers</TabsTrigger></TabsList>
      </Tabs>

      {tab === "orders" ? (
        <>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {FILTERS.map((item) => (
              <button key={item} type="button" onClick={() => setStatus(item)} className={cn("shrink-0 rounded-full border px-3 py-1 text-xs font-medium capitalize", status === item ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted")}>{item === "all" ? "All" : item.toLowerCase()}</button>
            ))}
          </div>
          <Card>
            <CardContent className="p-0">
              {orders.isLoading ? (
                <div className="space-y-2 p-4">{Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-14 w-full" />)}</div>
              ) : (orders.data ?? []).length === 0 ? (
                <Empty>No orders yet. Create one when you need to restock.</Empty>
              ) : (
                <div className="divide-y">
                  {(orders.data ?? []).map((order) => (
                    <button key={order.id} type="button" onClick={() => setOpenId(order.id)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-muted/40">
                      <div className="min-w-0 flex-1 basis-56">
                        <div className="flex flex-wrap items-center gap-1.5"><span className="text-sm font-semibold">{order.number}</span><Pill tone={STATUS_TONE[order.status]}>{order.status.toLowerCase()}</Pill></div>
                        <p className="text-xs text-muted-foreground">{order.supplierName ?? "No supplier"} · {when(order.createdAt)}</p>
                      </div>
                      <span className="text-xs text-muted-foreground">{order.unitsReceived} of {order.unitsOrdered} units</span>
                      <span className="text-sm font-bold tabular-nums">{money(currency, order.total)}</span>
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardContent className="p-0">
            {(suppliers.data ?? []).length === 0 ? (
              <Empty>No suppliers yet.</Empty>
            ) : (
              <div className="divide-y">
                {(suppliers.data ?? []).map((supplier) => (
                  <div key={supplier.id} className={cn("flex flex-wrap items-center gap-3 px-4 py-3", !supplier.active && "opacity-60")}>
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="text-sm font-semibold">{supplier.name}{!supplier.active ? " (inactive)" : ""}</p>
                      <p className="text-xs text-muted-foreground">{[supplier.phone, supplier.email].filter(Boolean).join(" · ") || "No contact on file"} · {supplier.orderCount} order{supplier.orderCount === 1 ? "" : "s"}</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setSupplierDialog({ id: Date.now(), editing: supplier })}>Edit</Button>
                    <Button size="sm" variant="ghost" disabled={update.isPending} onClick={() => update.mutate({ id: supplier.id, data: { active: !supplier.active } })}>{supplier.active ? "Deactivate" : "Reactivate"}</Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {newOrder ? <NewOrderDialog currency={currency} onClose={() => setNewOrder(false)} /> : null}
      {selected ? <OrderDialog key={selected.id + selected.status + selected.unitsReceived} order={selected} currency={currency} onClose={() => setOpenId(null)} /> : null}
      {supplierDialog ? <SupplierDialog key={supplierDialog.id} editing={supplierDialog.editing} onClose={() => setSupplierDialog(null)} /> : null}
    </div>
  );
}