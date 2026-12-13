"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";

export interface CreditEntryRow {
  id: string;
  kind: "ISSUE" | "SPEND" | "ADJUSTMENT" | "REVERSAL";
  amount: number;
  balanceAfter: number;
  reason: string | null;
  saleId: string | null;
  actorName: string;
  createdAt: string;
}

export interface CustomerCredit {
  balance: number;
  lifetimeIssued: number;
  lifetimeSpent: number;
  entries: CreditEntryRow[];
}

export function useCustomerCredit(customerId: string) {
  return useQuery<CustomerCredit>({ queryKey: ["credit", "customer", customerId], queryFn: () => api.get(`/store-credit/customers/${customerId}`), enabled: !!customerId });
}

export function useAdjustCredit(customerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { amount: number; reason: string }) => api.post(`/store-credit/customers/${customerId}/adjust`, data),
    onSuccess: () => void qc.invalidateQueries(),
  });
}

export function usePayWithCredit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ saleId, amount }: { saleId: string; amount?: number }) => api.post(`/store-credit/sales/${saleId}/pay`, { amount }),
    onSuccess: () => void qc.invalidateQueries(),
  });
}