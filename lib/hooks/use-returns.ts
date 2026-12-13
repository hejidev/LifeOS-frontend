"use client";

import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { useRefreshOps } from "@/lib/hooks/use-merchant-ops";

export function useReturnItems() {
  const refresh = useRefreshOps();
  return useMutation({
    mutationFn: (data: { saleId: string; items: { itemId: string; quantity: number }[]; restock: boolean; refundTo: "ORIGINAL" | "CREDIT" }) => api.post("/sale-returns", data),
    onSuccess: refresh,
  });
}