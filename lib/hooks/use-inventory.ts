"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { useStoreContext } from "@/lib/context/store-context";

export interface ExpiryRow {
  batchId: string;
  productId: string;
  productName: string;
  code: string | null;
  quantity: number;
  remaining: number;
  manufacturedAt: string | null;
  expiresAt: string;
  daysLeft: number;
}

interface Bucket {
  batches: number;
  units: number;
}

export interface ExpiryData {
  batches: ExpiryRow[];
  summary: { expired: Bucket; d7: Bucket; d30: Bucket; d60: Bucket };
}

export interface BatchRow {
  id: string;
  code: string | null;
  quantity: number;
  remaining: number;
  manufacturedAt: string | null;
  expiresAt: string | null;
  daysLeft: number | null;
}

export function useExpiry() {
  const { currentStoreId } = useStoreContext();
  return useQuery<ExpiryData>({
    queryKey: ["inventory", "expiry", currentStoreId],
    queryFn: () => api.get(`/inventory/expiry?storeId=${currentStoreId}`),
    enabled: !!currentStoreId,
    refetchInterval: 120000,
  });
}

export function useProductBatches(productId: string | null) {
  const { currentStoreId } = useStoreContext();
  return useQuery<BatchRow[]>({
    queryKey: ["inventory", "batches", productId, currentStoreId],
    queryFn: () => api.get(`/inventory/products/${productId}/batches?storeId=${currentStoreId}`).then((d) => d.batches),
    enabled: !!productId && !!currentStoreId,
  });
}

function useBatchMutation<T>(run: (input: T) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: run, onSuccess: () => void qc.invalidateQueries() });
}

export interface ReceiveBatchInput {
  productId: string;
  storeId?: string | null;
  quantity: number;
  manufacturedAt?: string;
  expiresAt?: string;
  code?: string;
  receive: boolean;
}

export const useReceiveBatch = () => useBatchMutation((data: ReceiveBatchInput) => api.post("/inventory/batches", { ...data, storeId: data.storeId ?? undefined }));
export const useUpdateBatch = () =>
  useBatchMutation(({ id, data }: { id: string; data: { manufacturedAt?: string | null; expiresAt?: string | null; code?: string | null } }) => api.patch(`/inventory/batches/${id}`, data));
export const useDeleteBatch = () => useBatchMutation((id: string) => api.delete(`/inventory/batches/${id}`));