"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { useStoreContext } from "@/lib/context/store-context";
import { useRefreshOps } from "@/lib/hooks/use-merchant-ops";

export interface StocktakeSummary {
  total: number;
  counted: number;
  mismatches: number;
  shortageUnits: number;
  shortageValue: number;
  surplusUnits: number;
  surplusValue: number;
}

export interface StocktakeListRow {
  id: string;
  name: string;
  status: "OPEN" | "COMPLETED" | "CANCELLED";
  createdByName: string;
  createdAt: string;
  completedAt: string | null;
  total: number;
  counted: number;
}

export interface StocktakeItem {
  productId: string;
  name: string;
  category: string | null;
  expected: number;
  counted: number | null;
  cost: number | null;
}

export interface StocktakeDetail {
  id: string;
  name: string;
  status: "OPEN" | "COMPLETED" | "CANCELLED";
  createdByName: string;
  createdAt: string;
  completedAt: string | null;
  summary: StocktakeSummary;
  items: StocktakeItem[];
}

export function useStocktakes() {
  const { currentStoreId } = useStoreContext();
  return useQuery<StocktakeListRow[]>({
    queryKey: ["stocktakes", "list", currentStoreId],
    queryFn: () => api.get(`/stocktakes?storeId=${currentStoreId}`).then((d) => d.stocktakes),
    enabled: !!currentStoreId,
  });
}

export function useStocktake(id: string | null) {
  return useQuery<StocktakeDetail>({
    queryKey: ["stocktakes", "detail", id],
    queryFn: () => api.get(`/stocktakes/${id}`).then((d) => d.stocktake),
    enabled: !!id,
  });
}

export function useStocktakeActions() {
  const qc = useQueryClient();
  const refresh = useRefreshOps();
  const { currentStoreId } = useStoreContext();
  const done = () => {
    void qc.invalidateQueries({ queryKey: ["stocktakes"] });
    refresh();
  };

  return {
    create: useMutation({
      mutationFn: (data: { name?: string; category?: string }) => api.post("/stocktakes", { ...data, storeId: currentStoreId }).then((d) => d.stocktake as StocktakeDetail),
      onSuccess: done,
    }),
    save: useMutation({
      mutationFn: ({ id, counts }: { id: string; counts: { productId: string; counted: number | null }[] }) => api.patch(`/stocktakes/${id}/counts`, { counts }),
      onSuccess: (_data, { id }) => void qc.invalidateQueries({ queryKey: ["stocktakes", "detail", id] }),
    }),
    complete: useMutation({ mutationFn: (id: string) => api.post(`/stocktakes/${id}/complete`).then((d) => d.summary as StocktakeSummary), onSuccess: done }),
    cancel: useMutation({ mutationFn: (id: string) => api.post(`/stocktakes/${id}/cancel`), onSuccess: done }),
  };
}