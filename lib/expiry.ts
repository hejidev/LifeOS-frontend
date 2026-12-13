export const ALERT_STEPS = [
    { days: 60, label: "2 months" },
    { days: 30, label: "1 month" },
    { days: 21, label: "3 weeks" },
    { days: 14, label: "2 weeks" },
    { days: 7, label: "1 week" },
    { days: 0, label: "On the day" },
  ];
  
  export type ExpiryTone = "expired" | "critical" | "warning" | "watch" | "ok";
  
  export function daysFromToday(date: string) {
    const [year, month, dayOfMonth] = date.split("-").map(Number);
    const now = new Date();
    return Math.round((Date.UTC(year, month - 1, dayOfMonth) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
  }
  
  export function expiryTone(days: number): ExpiryTone {
    if (days < 0) return "expired";
    if (days <= 7) return "critical";
    if (days <= 30) return "warning";
    if (days <= 60) return "watch";
    return "ok";
  }
  
  export function expiryText(days: number) {
    if (days < 0) return `Expired ${-days}d ago`;
    if (days === 0) return "Expires today";
    if (days === 1) return "Expires tomorrow";
    if (days <= 60) return `${days} days left`;
    return `${Math.round(days / 30)} months left`;
  }
  
  export const TONE_CLASS: Record<ExpiryTone, string> = {
    expired: "border-red-500/40 bg-red-500/15 text-red-600 dark:text-red-400",
    critical: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
    warning: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
    watch: "border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400",
    ok: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  };
  
  export const formatDay = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });