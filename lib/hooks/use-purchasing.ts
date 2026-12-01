"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { useStoreContext } from "@/lib/context/store-context";
import { useRefreshOps } from "@/lib/hooks/use-merchant-ops";

export type PurchaseStatus = "DRAFT" | "ORDERED" | "PARTIAL" | "RECEIVED" | "CANCELLED";

export interface SupplierRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  active: boolean;
  orderCount: number;
}

export interface OrderItem {
  id: string;
  productId: string;
  name: string;
  quantity: number;
  received: number;
  unitCost: number;
}

export interface PurchaseOrderRow {
  id: string;
  number: string;
  status: PurchaseStatus;
  note: string | null;
  supplierId: string | null;
  supplierName: string | null;
  total: number;
  createdByName: string;
  orderedAt: string | null;
  receivedAt: string | null;
  createdAt: string;
  unitsOrdered: number;
  unitsReceived: number;
  items: OrderItem[];
}

export function useSuppliers() {
  return useQuery<SupplierRow[]>({ queryKey: ["purchasing", "suppliers"], queryFn: () => api.get("/purchasing/suppliers").then((d) => d.suppliers) });
}

export function useOrders(status: string) {
  const { currentStoreId } = useStoreContext();
  return useQuery<PurchaseOrderRow[]>({
    queryKey: ["purchasing", "orders", status, currentStoreId],
    queryFn: () => api.get(`/purchasing/orders?status=${status}&storeId=${currentStoreId}`).then((d) => d.orders),
    enabled: !!currentStoreId,
  });
}

function useOrderMutation<T>(run: (input: T) => Promise<unknown>) {
  const qc = useQueryClient();
  const refresh = useRefreshOps();
  return useMutation({
    mutationFn: run,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["purchasing"] });
      refresh();
    },
  });
}

type Body = Record<string, unknown>;

export const useCreateSupplier = () => useOrderMutation((data: Body) => api.post("/purchasing/suppliers", data));
export const useUpdateSupplier = () => useOrderMutation(({ id, data }: { id: string; data: Body }) => api.patch(`/purchasing/suppliers/${id}`, data));
export const useCreateOrder = () => useOrderMutation((data: Body) => api.post("/purchasing/orders", data));
export const usePlaceOrder = () => useOrderMutation((id: string) => api.post(`/purchasing/orders/${id}/place`));
export const useCancelOrder = () => useOrderMutation((id: string) => api.post(`/purchasing/orders/${id}/cancel`));
export const useReceiveOrder = () => useOrderMutation(({ id, data }: { id: string; data: Body }) => api.post(`/purchasing/orders/${id}/receive`, data));