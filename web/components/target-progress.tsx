import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress";
import type { Student, Target } from "@/lib/api";
import { cn } from "@/lib/utils";

// Bar colour by state. With no passes the bar is empty, so the track itself is tinted red.
const STATUS = {
  none: { label: "none yet", className: "[&_[data-slot=progress-track]]:bg-red-100" },
  progress: {
    label: "in progress",
    className: "[&_[data-slot=progress-indicator]]:bg-[#fbb315]",
  },
  met: { label: "minimum met", className: "[&_[data-slot=progress-indicator]]:bg-[#0aac23]" },
} as const;

/** One bar per clinical target: graded passes against the minimum. */
export function TargetProgress({ student, targets }: { student: Student; targets: Target[] }) {
  return (
    <div className="flex flex-col gap-5">
      {targets.map((target) => {
        const passes = student.passes[target.name] ?? 0;
        const status = passes >= target.minimum ? "met" : passes > 0 ? "progress" : "none";
        return (
          <Progress
            key={target.name}
            // Students can go past the minimum; the bar stops at full.
            value={Math.min(passes, target.minimum)}
            max={target.minimum}
            aria-valuetext={`${passes} of ${target.minimum}, ${STATUS[status].label}`}
            className={cn("gap-2", STATUS[status].className)}
          >
            <ProgressLabel className="font-normal">{target.label}</ProgressLabel>
            <ProgressValue className="text-foreground">
              {() => `${passes} / ${target.minimum}`}
            </ProgressValue>
          </Progress>
        );
      })}
    </div>
  );
}
