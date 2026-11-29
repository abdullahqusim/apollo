import { Badge } from "@/components/ui/badge";
import type { Target } from "@/lib/api";
import { cn } from "@/lib/utils";

const STATUS = {
  none: {
    label: "none yet",
    className: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  },
  progress: {
    label: "in progress",
    className: "bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300",
  },
  met: {
    label: "minimum met",
    className: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  },
} as const;

/** "2 / 4" pill: red for none yet, yellow for in progress, green once the minimum is met. */
export function TargetPill({
  target,
  passes,
  focused,
}: {
  target: Target;
  passes: number;
  focused: boolean;
}) {
  const status = passes >= target.minimum ? "met" : passes > 0 ? "progress" : "none";
  return (
    <Badge
      variant="outline"
      className={cn("border-transparent tabular-nums", STATUS[status].className)}
      title={focused ? "Focus" : undefined}
    >
      {passes} / {target.minimum}
      <span className="sr-only">
        {" "}
        ({STATUS[status].label}
        {focused ? ", focus" : ""})
      </span>
    </Badge>
  );
}
