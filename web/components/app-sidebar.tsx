"use client";

import { CalendarDays, GraduationCap, Phone, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";

import { ToothIcon } from "@/components/tooth-icon";
import { Badge } from "@/components/ui/badge";
import { useLiveEvents } from "@/hooks/use-live-events";
import { getCalls } from "@/lib/api";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";

const PAGES = [
  { href: "/", label: "Schedule", icon: CalendarDays },
  { href: "/students", label: "Students", icon: GraduationCap },
  { href: "/patients", label: "Patients", icon: Users },
  { href: "/triage", label: "Triage", icon: Phone },
];

/** A call arriving, being summarised, approved or rejected can all change the count. */
const TRIAGE_EVENTS = ["call", "triage_done"];

/** How many calls are still waiting for a clinician to approve or reject them. */
function useWaitingCalls(): number {
  const [waiting, setWaiting] = useState(0);
  const load = useCallback(() => {
    getCalls().then(
      (calls) => setWaiting(calls.filter((call) => !call.approved_at && !call.rejected_at).length),
      // The API being down is shown on the pages themselves; here it just means no badge.
      () => setWaiting(0),
    );
  }, []);
  useEffect(load, [load]);
  useLiveEvents(load, TRIAGE_EVENTS);
  return waiting;
}

function NavLinks({ pathname }: { pathname: string | null }) {
  const waiting = useWaitingCalls();
  return PAGES.map((page) => (
    <SidebarMenuItem key={page.href}>
      <SidebarMenuButton
        isActive={
          pathname !== null &&
          (page.href === "/"
            ? pathname === "/"
            : pathname.startsWith(page.href))
        }
        tooltip={page.label}
        render={<Link href={page.href} />}
      >
        <page.icon aria-hidden />
        <span>{page.label}</span>
        {/* At the right end of the item, in the theme's own destructive Badge. */}
        {page.href === "/triage" && waiting > 0 && (
          <Badge variant="destructive" className="ml-auto tabular-nums">
            {waiting > 99 ? "99+" : waiting}
            <span className="sr-only"> waiting for review</span>
          </Badge>
        )}
      </SidebarMenuButton>
    </SidebarMenuItem>
  ));
}

function ActiveNavLinks() {
  return <NavLinks pathname={usePathname()} />;
}

export function AppSidebar() {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href="/" />}>
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <ToothIcon className="size-4" aria-hidden />
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">Apollo</span>
                <span className="truncate text-xs text-muted-foreground">
                  Dental hospital
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {/* The highlight needs the URL, which is not known while a page is prerendered. */}
              <Suspense fallback={<NavLinks pathname={null} />}>
                <ActiveNavLinks />
              </Suspense>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
