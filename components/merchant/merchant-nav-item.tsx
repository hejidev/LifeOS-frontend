"use client";

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import type { NavBadge } from "@/lib/hooks/use-nav-badges";
import { cn } from "@/lib/utils";

const TONES = {
  danger: "bg-red-500 text-white",
  warning: "bg-amber-500 text-white",
  primary: "bg-primary text-primary-foreground",
};

interface Props {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  badge?: NavBadge;
}

export function MerchantNavItem({ href, label, icon: Icon, active, badge }: Props) {
  const { setOpenMobile } = useSidebar();

  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active} tooltip={badge ? `${label} (${badge.count})` : label}>
        <Link href={href} onClick={() => setOpenMobile(false)}>
          <Icon className="h-4 w-4" />
          <span>{label}</span>
        </Link>
      </SidebarMenuButton>
      {badge ? (
        <SidebarMenuBadge className={cn("rounded-full px-1.5 text-[10px] font-bold", TONES[badge.tone])}>
          {badge.count > 99 ? "99+" : badge.count}
        </SidebarMenuBadge>
      ) : null}
    </SidebarMenuItem>
  );
}