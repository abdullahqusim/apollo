/** Patient availability: the weekdays they can attend. Ids look like "mon". */
export const DAYS = [
  { id: "mon", short: "Mon", long: "Monday" },
  { id: "tue", short: "Tue", long: "Tuesday" },
  { id: "wed", short: "Wed", long: "Wednesday" },
  { id: "thu", short: "Thu", long: "Thursday" },
  { id: "fri", short: "Fri", long: "Friday" },
] as const;

/** Short labels for the available days, in week order. */
export function summariseAvailability(days: string[]): string[] {
  return DAYS.filter((day) => days.includes(day.id)).map((day) => day.short);
}
