import {
    Activity, Banknote, BarChart3, Bell, Calendar, ClipboardList, Coins, FileText, LayoutDashboard,
    MapPin, MessageSquare, Package, Receipt, RotateCcw, Settings, ShieldCheck, ShoppingCart,
    TrendingUp, Truck, UserCog, Users, Wallet, type LucideIcon,
  } from "lucide-react";
  
  export interface MerchantNavItem {
    href: string;
    label: string;
    icon: LucideIcon;
  }
  
  export interface MerchantNavGroup {
    label: string | null;
    items: MerchantNavItem[];
  }
  
  export const merchantNav: MerchantNavGroup[] = [
    {
      label: null,
      items: [{ href: "/merchant/dashboard", label: "Overview", icon: LayoutDashboard }],
    },
    {
      label: "Selling",
      items: [
        { href: "/merchant/pos", label: "Point of Sale", icon: ShoppingCart },
        { href: "/merchant/sales", label: "Sales", icon: Receipt },
        { href: "/merchant/receivables", label: "Unpaid", icon: Wallet },
        { href: "/merchant/register", label: "Cash Register", icon: Banknote },
        { href: "/merchant/customers", label: "Customers", icon: Users },
      ],
    },
    {
      label: "Stock",
      items: [
        { href: "/merchant/products", label: "Products", icon: Package },
        { href: "/merchant/purchasing", label: "Purchasing", icon: Truck },
        { href: "/merchant/stock-count", label: "Stock count", icon: ClipboardList },
      ],
    },
    {
      label: "Money",
      items: [
        { href: "/merchant/payments", label: "Payments to confirm", icon: ShieldCheck },
        { href: "/merchant/refunds", label: "Refund requests", icon: RotateCcw },
        { href: "/merchant/expenses", label: "Expenses", icon: Coins },
      ],
    },
    {
      label: "Insights",
      items: [
        { href: "/merchant/reports", label: "Daily Report", icon: FileText },
        { href: "/merchant/analytics", label: "Analytics", icon: BarChart3 },
      ],
    },
    {
      label: "Team",
      items: [
        { href: "/merchant/chat", label: "Team Chat", icon: MessageSquare },
        { href: "/merchant/staff", label: "Staff", icon: UserCog },
        { href: "/merchant/staff/activity", label: "Staff Activity", icon: Activity },
        { href: "/merchant/staff/performance", label: "Performance", icon: TrendingUp },
        { href: "/merchant/staff/schedule", label: "Schedule", icon: Calendar },
        { href: "/merchant/locations", label: "Locations", icon: MapPin },
      ],
    },
    {
      label: "Account",
      items: [
        { href: "/merchant/notifications", label: "Notifications", icon: Bell },
        { href: "/merchant/settings", label: "Settings", icon: Settings },
      ],
    },
  ];
  
  export const merchantHrefs = merchantNav.flatMap((group) => group.items.map((item) => item.href));