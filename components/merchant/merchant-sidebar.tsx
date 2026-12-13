"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sparkles } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar";
import { useNavBadges } from "@/lib/hooks/use-nav-badges";
import { MerchantNavItem } from "./merchant-nav-item";
import { merchantHrefs, merchantNav } from "./merchant-nav";
import { StoreSwitcher } from "./store-switcher";

function activeHref(pathname: string) {
  return merchantHrefs
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];
}

export function MerchantSidebar() {
  const pathname = usePathname();
  const badges = useNavBadges();
  const { setOpenMobile } = useSidebar();
  const current = activeHref(pathname);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b">
        <div className="flex items-center gap-3 px-2 py-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="group-data-[collapsible=icon]:hidden">
            <h2 className="text-sm font-semibold leading-none">LifeOS</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Merchant Portal</p>
          </div>
        </div>
        <div className="px-2 pb-2 group-data-[collapsible=icon]:hidden">
          <StoreSwitcher />
        </div>
      </SidebarHeader>

      <SidebarContent>
        {merchantNav.map((group, index) => (
          <SidebarGroup key={group.label ?? `group-${index}`}>
            {group.label ? <SidebarGroupLabel>{group.label}</SidebarGroupLabel> : null}
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <MerchantNavItem key={item.href} href={item.href} label={item.label} icon={item.icon} active={item.href === current} badge={badges[item.href]} />
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild className="text-sm" tooltip="Back to LifeOS">
              <Link href="/app/dashboard" onClick={() => setOpenMobile(false)}>
                <Sparkles className="h-4 w-4" />
                <span>Back to LifeOS</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}