const DAY = 86_400_000;

export const utcToday = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};

export const daysLeft = (date: Date) => Math.round((date.getTime() - utcToday().getTime()) / DAY);

export const day = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);

export const parseDay = (value: string) => new Date(`${value}T00:00:00.000Z`);

export interface Allocatable {
  id: string;
  quantity: number;
  expiresAt: Date | null;
  createdAt: Date;
}

export function allocateRemaining(batches: Allocatable[], stock: number) {
  const ordered = [...batches].sort((a, b) => {
    const left = a.expiresAt ? a.expiresAt.getTime() : Infinity;
    const right = b.expiresAt ? b.expiresAt.getTime() : Infinity;
    if (left !== right) return left < right ? 1 : -1;
    return b.createdAt.getTime() - a.createdAt.getTime();
  });
  const out = new Map<string, number>();
  let remaining = Math.max(0, stock);
  for (const batch of ordered) {
    const take = Math.min(batch.quantity, remaining);
    out.set(batch.id, take);
    remaining -= take;
  }
  return out;
}