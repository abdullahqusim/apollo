import { ToothIcon } from "@/components/tooth-icon";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** The frame for pages a patient opens from a text: the Apollo name, then the page. */
export function PatientShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col gap-6 p-4 py-8">
      <div className="flex items-center gap-2">
        <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <ToothIcon className="size-4" aria-hidden />
        </div>
        <div className="grid text-sm leading-tight">
          <span className="font-medium">Apollo</span>
          <span className="text-xs text-muted-foreground">Dental hospital</span>
        </div>
      </div>
      {children}
    </main>
  );
}

/** A card with a heading and a sentence or two, for "thank you" and error states. */
export function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1>{title}</h1>
        </CardTitle>
        <CardDescription>{children}</CardDescription>
      </CardHeader>
    </Card>
  );
}
