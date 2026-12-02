export interface ReturnableSale {
    subtotal: number;
    total: number;
    refundedTotal?: number;
    items: { id: string; quantity: number; returned?: number; lineTotal: number }[];
  }
  
  export const remainingUnits = (item: { quantity: number; returned?: number }) => item.quantity - (item.returned ?? 0);
  
  export function estimateReturn(sale: ReturnableSale, picked: Record<string, number>) {
    let gross = 0;
    let count = 0;
    for (const item of sale.items) {
      const quantity = picked[item.id] ?? 0;
      if (quantity > 0) {
        gross += (item.lineTotal / item.quantity) * quantity;
        count += quantity;
      }
    }
    const ratio = sale.subtotal > 0 ? sale.total / sale.subtotal : 1;
    const remaining = Math.round((sale.total - (sale.refundedTotal ?? 0)) * 100) / 100;
    const completes = count > 0 && sale.items.every((item) => (item.returned ?? 0) + (picked[item.id] ?? 0) >= item.quantity);
    const amount = completes ? remaining : Math.min(Math.round(gross * ratio * 100) / 100, remaining);
    return { amount, completes, count };
  }