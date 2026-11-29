import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";

/** Top bar for a page: sidebar toggle, title, and the page's actions on the right. */
export function PageHeader({
  title,
  parent,
  children,
}: {
  title: string;
  /** The page this one sits under, shown as a link before the title. */
  parent?: { href: string; label: string };
  children?: React.ReactNode;
}) {
  return (
    <header className="flex h-16 shrink-0 items-center gap-2 px-4">
      <SidebarTrigger className="-ml-1" />
      <Separator
        orientation="vertical"
        className="mr-2 data-vertical:h-4 data-vertical:self-center"
      />
      {parent && (
        <>
          <Link href={parent.href} className="text-muted-foreground hover:text-foreground">
            {parent.label}
          </Link>
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
        </>
      )}
      <h1 className="font-medium">{title}</h1>
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </header>
  );
}
