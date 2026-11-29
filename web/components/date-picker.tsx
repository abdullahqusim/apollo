"use client";

import { CalendarIcon } from "lucide-react";
import { useState } from "react";
import type { Matcher } from "react-day-picker";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const DATE = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** "1990-04-23" -> local Date, without the timezone shift `new Date(iso)` can cause. */
export function fromIsoDate(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function toIsoDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Calendar date picker. `value` is an ISO date ("2026-11-30") or "" when unset. */
export function DatePicker({
  id,
  value,
  onChange,
  disabled,
  startMonth,
  endMonth,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** Days that cannot be picked. */
  disabled?: Matcher | Matcher[];
  /** The earliest and latest months the dropdowns offer. */
  startMonth?: Date;
  endMonth?: Date;
}) {
  const [open, setOpen] = useState(false);
  const selected = value ? fromIsoDate(value) : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="secondary"
            className={cn(
              "w-full justify-between font-normal",
              !selected && "text-muted-foreground",
            )}
          />
        }
      >
        {selected ? DATE.format(selected) : "Select date"}
        <CalendarIcon aria-hidden />
      </PopoverTrigger>
      <PopoverContent className="w-(--anchor-width) p-0" align="start">
        <Calendar
          mode="single"
          // Full width of the field, with rows kept short instead of square.
          className="w-full [&_td]:aspect-auto [&_td]:h-9 [&_td>button]:aspect-auto [&_td>button]:h-9"
          classNames={{ root: "w-full" }}
          // Month and year dropdowns, so a distant year is two clicks away.
          captionLayout="dropdown"
          weekStartsOn={1}
          selected={selected}
          defaultMonth={selected ?? endMonth}
          startMonth={startMonth}
          endMonth={endMonth}
          disabled={disabled}
          onSelect={(date) => {
            if (!date) return;
            onChange(toIsoDate(date));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
