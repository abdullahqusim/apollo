"use client";

import { format, isSameDay } from "date-fns";
import {
  Check,
  CircleDashed,
  ClipboardList,
  Clock,
  Pencil,
  Undo2,
  UserX,
  X,
} from "lucide-react";
import { useState, type PointerEvent } from "react";

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";

import type { Appointment, Student } from "@/lib/api";
import { CLOSE_HOUR, OPEN_HOUR } from "@/lib/schedule";
import { cn } from "@/lib/utils";

/** Height of one clinic hour on screen. */
const HOUR_PX = 96;
/** Height of one 15-minute step. */
const SLOT_PX = HOUR_PX / 4;
const SLOTS = (CLOSE_HOUR - OPEN_HOUR) * 4;
const HOURS = Array.from(
  { length: CLOSE_HOUR - OPEN_HOUR },
  (_, index) => OPEN_HOUR + index,
);

/**
 * Colour of the strip down the left of an appointment's card, by status.
 * Cancelled ones are not shown.
 */
const ACCENT: Record<Appointment["status"], string> = {
  scheduled: "bg-primary",
  in_progress: "bg-yellow-400",
  completed: "bg-green-500",
  did_not_attend: "bg-red-400",
  cancelled: "",
};

/**
 * The small round icon in the corner of a card, by status. Cancelled
 * appointments are not shown.
 */
const MARK: Partial<
  Record<
    Appointment["status"],
    {
      label: string;
      icon: typeof Check;
      className: string;
    }
  >
> = {
  scheduled: {
    label: "Scheduled",
    icon: Clock,
    className: "bg-primary/10 text-primary",
  },
  in_progress: {
    label: "In progress",
    icon: CircleDashed,
    className:
      "bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300",
  },
  completed: {
    label: "Completed",
    icon: Check,
    className:
      "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  },
  did_not_attend: {
    label: "Did not attend",
    icon: UserX,
    className: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  },
};

// The menu items override the default hover colours, hence the `!`.
const YELLOW =
  "text-yellow-700! focus:bg-yellow-100! focus:text-yellow-800! *:[svg]:text-yellow-700!";
const GREEN =
  "text-green-700! focus:bg-green-100! focus:text-green-800! *:[svg]:text-green-700!";
const RED =
  "text-red-700! focus:bg-red-100! focus:text-red-800! *:[svg]:text-red-700!";

/** Statuses an appointment can be moved to from its right-click menu. */
const STATUS_ACTIONS: {
  status: Appointment["status"];
  label: string;
  icon: typeof Check;
  className?: string;
}[] = [
  { status: "scheduled", label: "Mark as scheduled", icon: Undo2 },
  {
    status: "in_progress",
    label: "Mark in progress",
    icon: CircleDashed,
    className: YELLOW,
  },
  {
    status: "completed",
    label: "Mark completed",
    icon: Check,
    className: GREEN,
  },
  {
    status: "did_not_attend",
    label: "Mark as did not attend",
    icon: UserX,
    className: RED,
  },
  { status: "cancelled", label: "Cancel appointment", icon: X },
];

/** One column of the grid: a bay and the students who work in it. */
export type Bay = { number: number; students: Student[] };

function timeRange(appointment: Appointment): string {
  return `${format(new Date(appointment.starts_at), "HH:mm")}–${format(new Date(appointment.ends_at), "HH:mm")}`;
}

/** "10:15" for a 15-minute step counted from opening time. */
function slotTime(slot: number): string {
  const minutes = OPEN_HOUR * 60 + slot * 15;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Minutes since the clinic opened, for a time on that day. */
function minutesIn(date: Date): number {
  return (date.getHours() - OPEN_HOUR) * 60 + date.getMinutes();
}

type Placed = {
  appointment: Appointment;
  start: number;
  end: number;
  lane: number;
  lanes: number;
};

/**
 * Appointments at the same time in one bay (two students sharing it) sit side by
 * side: each gets a lane, and an overlapping group shares the group's lane count.
 */
function place(appointments: Appointment[]): Placed[] {
  const sorted = appointments
    .map((appointment) => ({
      appointment,
      start: minutesIn(new Date(appointment.starts_at)),
      end: minutesIn(new Date(appointment.ends_at)),
      lane: 0,
      lanes: 1,
    }))
    .sort((a, b) => a.start - b.start || a.end - b.end);

  let group: Placed[] = [];
  let groupEnd = -Infinity;
  const closeGroup = () => {
    const lanes = Math.max(0, ...group.map((placed) => placed.lane)) + 1;
    for (const placed of group) placed.lanes = lanes;
    group = [];
  };

  for (const placed of sorted) {
    if (placed.start >= groupEnd) closeGroup();
    const taken = new Set(
      group
        .filter((other) => other.end > placed.start)
        .map((other) => other.lane),
    );
    while (taken.has(placed.lane)) placed.lane += 1;
    group.push(placed);
    groupEnd = Math.max(groupEnd, placed.end);
  }
  closeGroup();
  return sorted;
}

/** One clinic day: a column per bay, with appointments placed by time. */
export function DayGrid({
  day,
  bays,
  appointments,
  onSlotSelect,
  onOpen,
  onEdit,
  onStatusChange,
}: {
  day: Date;
  bays: Bay[];
  appointments: Appointment[];
  /**
   * An empty part of a bay was clicked or dragged over. `start` is on a 15-minute
   * mark; `minutes` is the dragged length, or null for a plain click.
   */
  onSlotSelect: (bay: Bay, start: Date, minutes: number | null) => void;
  /** An appointment was clicked: open the visit (the patient's chart and notes). */
  onOpen: (appointment: Appointment) => void;
  /** Chosen from an appointment's right-click menu. */
  onEdit: (appointment: Appointment) => void;
  onStatusChange: (
    appointment: Appointment,
    status: Appointment["status"],
  ) => void;
}) {
  const now = new Date();
  // The 15-minute steps being dragged over in one bay, while the pointer is down.
  const [drag, setDrag] = useState<{
    bay: number;
    from: number;
    to: number;
  } | null>(null);

  // The 15-minute step under the pointer in one bay, before anything is pressed.
  const [hover, setHover] = useState<{ bay: number; slot: number } | null>(
    null,
  );

  const slotAt = (event: PointerEvent<HTMLDivElement>) => {
    const y = event.clientY - event.currentTarget.getBoundingClientRect().top;
    return Math.max(0, Math.min(Math.floor(y / SLOT_PX), SLOTS - 1));
  };

  return (
    <div className="flex w-max min-w-full flex-col">
      <div className="flex border-b">
        <div className="w-14 shrink-0" />
        {bays.map((bay) => (
          <div key={bay.number} className="min-w-44 flex-1 px-2 pb-2 text-sm">
            <div className="font-medium">Bay {bay.number}</div>
            <div className="truncate text-muted-foreground">
              {bay.students.map((student) => student.name).join(", ")}
            </div>
          </div>
        ))}
      </div>

      <div className="flex">
        <div
          className="relative w-14 shrink-0"
          style={{ height: HOURS.length * HOUR_PX }}
        >
          {[...HOURS, CLOSE_HOUR].map((hour, index) => (
            <span
              key={hour}
              className="absolute right-2 -translate-y-1/2 text-xs text-muted-foreground tabular-nums first:translate-y-0 last:-translate-y-full"
              style={{ top: index * HOUR_PX }}
            >
              {String(hour).padStart(2, "0")}:00
            </span>
          ))}
        </div>

        {bays.map((bay) => {
          const placed = place(
            appointments.filter(
              (appointment) =>
                appointment.status !== "cancelled" &&
                appointment.clinic_bay === bay.number,
            ),
          );
          return (
            <div
              key={bay.number}
              className="relative min-w-44 flex-1 cursor-pointer touch-none border-b border-l bg-muted/60 select-none"
              style={{ height: HOURS.length * HOUR_PX }}
              onPointerDown={(event) => {
                // Only presses on the empty part of the column start a booking. Events
                // from the right-click menu also arrive here (it is a React child of the
                // column), and capturing the pointer for them would swallow the click.
                if (event.button !== 0 || event.target !== event.currentTarget)
                  return;
                setHover(null);
                // Keep receiving moves if the pointer leaves the column mid-drag.
                try {
                  event.currentTarget.setPointerCapture(event.pointerId);
                } catch {
                  // Not every pointer can be captured; the drag still works inside the column.
                }
                const slot = slotAt(event);
                setDrag({ bay: bay.number, from: slot, to: slot });
              }}
              onPointerMove={(event) => {
                if (drag?.bay === bay.number) {
                  // An appointment can be at most 4 hours (16 steps) long.
                  const slot = slotAt(event);
                  const to = Math.max(
                    drag.from - 15,
                    Math.min(slot, drag.from + 15),
                  );
                  setDrag({ ...drag, to });
                } else if (!drag) {
                  // Show where an appointment would start, unless over an existing one.
                  setHover(
                    event.target === event.currentTarget
                      ? { bay: bay.number, slot: slotAt(event) }
                      : null,
                  );
                }
              }}
              onPointerLeave={() => setHover(null)}
              onPointerUp={() => {
                if (drag?.bay !== bay.number) return;
                const first = Math.min(drag.from, drag.to);
                const last = Math.max(drag.from, drag.to);
                const start = new Date(day);
                start.setHours(OPEN_HOUR, first * 15, 0, 0);
                onSlotSelect(
                  bay,
                  start,
                  last > first ? (last - first + 1) * 15 : null,
                );
                setDrag(null);
              }}
              onPointerCancel={() => setDrag(null)}
            >
              {HOURS.slice(1).map((hour, index) => (
                <div
                  key={hour}
                  className="pointer-events-none absolute inset-x-0 border-t"
                  style={{ top: (index + 1) * HOUR_PX }}
                />
              ))}

              {isSameDay(day, now) &&
                minutesIn(now) >= 0 &&
                minutesIn(now) <= HOURS.length * 60 && (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-destructive"
                    style={{ top: (minutesIn(now) / 60) * HOUR_PX }}
                  />
                )}

              {/* Before pressing: the 15-minute step under the pointer, with its time. */}
              {hover?.bay === bay.number && (
                <div
                  className="pointer-events-none absolute inset-x-0.5 z-10 flex items-center rounded-lg bg-primary/15 px-2 text-xs font-medium text-primary"
                  style={{ top: hover.slot * SLOT_PX, height: SLOT_PX }}
                >
                  {slotTime(hover.slot)}
                </div>
              )}

              {/* While dragging: the time range that will be booked. */}
              {drag?.bay === bay.number && (
                <div
                  className="pointer-events-none absolute inset-x-0.5 z-10 rounded-lg bg-primary/20 px-2 py-1 text-xs font-medium text-primary ring-1 ring-primary"
                  style={{
                    top: Math.min(drag.from, drag.to) * SLOT_PX,
                    height: (Math.abs(drag.to - drag.from) + 1) * SLOT_PX,
                  }}
                >
                  {slotTime(Math.min(drag.from, drag.to))}–
                  {slotTime(Math.max(drag.from, drag.to) + 1)}
                </div>
              )}

              {placed.map(({ appointment, start, end, lane, lanes }) => {
                const mark = MARK[appointment.status];
                return (
                  <ContextMenu key={appointment.id}>
                    <ContextMenuTrigger
                      render={
                        <button
                          type="button"
                          // Keep a press on an appointment from starting a drag on the bay behind it.
                          onPointerDown={(event) => event.stopPropagation()}
                          onClick={() => onOpen(appointment)}
                          style={{
                            top: (start / 60) * HOUR_PX + 1,
                            height: ((end - start) / 60) * HOUR_PX - 2,
                            left: `calc(${(lane / lanes) * 100}% + 3px)`,
                            width: `calc(${100 / lanes}% - 6px)`,
                            // Cards arrive in a short cascade down the day.
                            animationDelay: `${Math.round(start / 3)}ms`,
                          }}
                        />
                      }
                      className={cn(
                        "absolute flex cursor-pointer flex-col overflow-hidden rounded-xl bg-card pr-2 pl-4 text-left text-xs leading-tight shadow-sm ring-1 ring-foreground/5 outline-none dark:ring-foreground/10",
                        "transition-[translate,box-shadow] duration-200 hover:z-10 hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50",
                        "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:fill-mode-backwards motion-safe:duration-300",
                        end - start >= 45 ? "py-2" : "justify-center",
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "absolute inset-y-1.5 left-1.5 w-1 rounded-full",
                          ACCENT[appointment.status],
                        )}
                      />
                      {end - start >= 30 ? (
                        <span className="flex items-start gap-1">
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span
                              className={cn(
                                "truncate font-medium",
                                end - start >= 45 && "text-sm",
                              )}
                            >
                              {appointment.patient_name}
                            </span>
                            <span className="truncate text-muted-foreground tabular-nums">
                              {timeRange(appointment)}
                            </span>
                            {end - start >= 45 && bay.students.length > 1 && (
                              <span className="truncate text-muted-foreground">
                                {appointment.student_name}
                              </span>
                            )}
                          </span>
                          {mark && (
                            <span
                              title={mark.label}
                              className={cn(
                                "flex size-5 shrink-0 items-center justify-center rounded-full",
                                mark.className,
                              )}
                            >
                              <mark.icon aria-hidden className="size-3" />
                              <span className="sr-only">{mark.label}</span>
                            </span>
                          )}
                        </span>
                      ) : (
                        // A 15-minute appointment only has room for one line.
                        <span className="truncate">
                          <span className="font-medium">
                            {appointment.patient_name}
                          </span>
                          <span className="text-muted-foreground">
                            {" "}
                            {timeRange(appointment)}
                          </span>
                        </span>
                      )}
                    </ContextMenuTrigger>
                    <ContextMenuContent>
                      <ContextMenuItem onClick={() => onOpen(appointment)}>
                        <ClipboardList aria-hidden />
                        Open chart
                      </ContextMenuItem>
                      <ContextMenuItem onClick={() => onEdit(appointment)}>
                        <Pencil aria-hidden />
                        Edit
                      </ContextMenuItem>
                      <ContextMenuSeparator />
                      {/* Every status except the one it already has. */}
                      {STATUS_ACTIONS.filter(
                        (action) => action.status !== appointment.status,
                      ).map((action) => (
                        <ContextMenuItem
                          key={action.status}
                          className={action.className}
                          onClick={() =>
                            onStatusChange(appointment, action.status)
                          }
                        >
                          <action.icon aria-hidden />
                          {action.label}
                        </ContextMenuItem>
                      ))}
                    </ContextMenuContent>
                  </ContextMenu>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
