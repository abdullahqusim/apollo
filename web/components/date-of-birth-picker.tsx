"use client";

import { DatePicker } from "@/components/date-picker";

/** Date picker for a date of birth: any day from 1900 up to today. */
export function DateOfBirthPicker(props: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const today = new Date();
  return (
    <DatePicker
      {...props}
      startMonth={new Date(1900, 0)}
      endMonth={today}
      disabled={{ after: today }}
    />
  );
}
