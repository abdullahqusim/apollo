import { addDays, startOfDay } from "date-fns";

/** Clinic hours, shown on the schedule and offered when booking. */
export const OPEN_HOUR = 9;
export const CLOSE_HOUR = 17;

/** The longest an appointment can be, in minutes. */
export const MAX_MINUTES = 240;

/** Start times offered when booking: every 15 minutes while the clinic is open. */
export const START_TIMES: string[] = [];
for (let minutes = OPEN_HOUR * 60; minutes < CLOSE_HOUR * 60; minutes += 15) {
  START_TIMES.push(timeOf(minutes));
}

/** `date` if it is a weekday, otherwise the Monday that follows. */
export function clinicDay(date: Date): Date {
  const day = date.getDay();
  return startOfDay(
    day === 6 ? addDays(date, 2) : day === 0 ? addDays(date, 1) : date,
  );
}

/** The clinic day before (`step` -1) or after (`step` 1) `date`, skipping weekends. */
export function stepClinicDay(date: Date, step: 1 | -1): Date {
  let next = addDays(date, step);
  while (next.getDay() === 0 || next.getDay() === 6) next = addDays(next, step);
  return next;
}

/** "10:15" -> 615 minutes since midnight. */
export function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

/** 615 minutes since midnight -> "10:15". */
export function timeOf(minutes: number): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}
