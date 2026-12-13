"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { useStoreContext } from "@/lib/context/store-context";
import { useExpiry } from "@/lib/hooks/use-inventory";

export type BadgeTone = "danger" | "warning" | "primary";

export interface NavBadge {
  count: number;
  tone: BadgeTone;
}

interface AttentionCounts {
  lowStock: number;
  needsReview: number;
  owedCount: number;
  unconfirmedCount: number;
  pendingRefunds: number;
  unreadChat: number;
  unreadNotifications: number;
}

export function useNavBadges() {
  const { currentStoreId } = useStoreContext();

  const attention = useQuery<AttentionCounts>({
    queryKey: ["ops", "nav-attention", currentStoreId],
    queryFn: () => api.get(`/ops/attention?storeId=${currentStoreId}`),
    enabled: !!currentStoreId,
    refetchInterval: 60000,
    staleTime: 30000,
  });
  const expiry = useExpiry();

  const counts = attention.data;
  const summary = expiry.data?.summary;
  const expiring = summary ? summary.expired.batches + summary.d30.batches : 0;

  const entries: [string, number, BadgeTone][] = [
    ["/merchant/sales", counts?.needsReview ?? 0, "danger"],
    ["/merchant/receivables", counts?.owedCount ?? 0, "warning"],
    ["/merchant/payments", counts?.unconfirmedCount ?? 0, "warning"],
    ["/merchant/refunds", counts?.pendingRefunds ?? 0, "danger"],
    ["/merchant/products", (counts?.lowStock ?? 0) + expiring, (summary?.expired.batches ?? 0) > 0 ? "danger" : "warning"],
    ["/merchant/chat", counts?.unreadChat ?? 0, "primary"],
    ["/merchant/notifications", counts?.unreadNotifications ?? 0, "primary"],
  ];

  const badges: Record<string, NavBadge> = {};
  for (const [href, count, tone] of entries) if (count > 0) badges[href] = { count, tone };
  return badges;
}