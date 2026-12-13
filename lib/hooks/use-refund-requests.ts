"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { useRefreshOps } from "@/lib/hooks/use-merchant-ops";

export interface RefundRequestRow {
  id: string;
  saleId: string;
  receiptNumber: string;
  amount: number;
  reason: string;
  status: "PENDING" | "APPROVED" | "DECLINED" | "CANCELLED";
  requestedByName: string;
  decidedByName: string | null;
  decisionNote: string | null;
  items: { itemId: string; name: string; quantity: number }[] | null;
  restock: boolean;
  createdAt: string;
  decidedAt: string | null;
}

export function useRefundRequests() {
  return useQuery<RefundRequestRow[]>({
    queryKey: ["ops", "refunds"],
    queryFn: () => api.get("/refund-requests").then((d) => d.requests),
    refetchInterval: 30000,
  });
}

export function useApproveRefund() {
  const refresh = useRefreshOps();
  return useMutation({ mutationFn: ({ id, refundTo }: { id: string; refundTo: "ORIGINAL" | "CREDIT" }) => api.post(`/refund-requests/${id}/approve`, { refundTo }), onSuccess: refresh });
}

export function useDeclineRefund() {
  const refresh = useRefreshOps();
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) => api.post(`/refund-requests/${id}/decline`, { note }),
    onSuccess: refresh,
  });
}