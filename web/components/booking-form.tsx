"use client";

import { CalendarDays, Check, Clock, MapPin, UserRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { bookAppointment, moveAppointment, type Slot } from "@/app/book/[token]/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** What the API offers a patient for their booking link. */
export type BookingOffer = {
  student_name: string;
  clinic_bay: number;
  /** Their appointment, once booked. */
  appointment: Slot | null;
  /** Days with free slots, soonest first. `date` is the UK date, e.g. "2026-12-01". */
  days: { date: string; slots: Slot[] }[];
};

// The clinic is in the UK, so times are shown in UK time wherever the phone is.
const UK = "Europe/London";
const LONG_DAY = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: UK,
});
const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: UK });
const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: UK });
const DAY_NUMBER = new Intl.DateTimeFormat("en-GB", { day: "numeric", timeZone: UK });
const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: UK });
const HOUR = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: UK });

const time = (iso: string) => TIME.format(new Date(iso));
const longDay = (iso: string) => LONG_DAY.format(new Date(iso));
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

/** Who the appointment is with, where, and how long it lasts. */
function StudentSummary({ offer }: { offer: BookingOffer }) {
  return (
    <div className="flex items-center gap-3 rounded-3xl bg-muted/60 p-3">
      <div
        aria-hidden
        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 font-medium text-primary"
      >
        {initials(offer.student_name)}
      </div>
      <div className="grid min-w-0 flex-1 leading-tight">
        <span className="truncate font-medium">{offer.student_name}</span>
        <span className="truncate text-xs text-muted-foreground">
          Student dentist · Clinic bay {offer.clinic_bay}
        </span>
      </div>
      <Badge variant="secondary">
        <Clock aria-hidden />2 hours
      </Badge>
    </div>
  );
}

function Detail({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof Clock;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon aria-hidden className="size-4" />
      </div>
      <div className="grid leading-tight">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="font-medium">{children}</dd>
      </div>
    </div>
  );
}

/** Confirmation of a booked appointment, with the way to move it. */
export function Booked({
  token,
  slot,
  offer,
  moved = false,
}: {
  token: string;
  slot: Slot;
  offer: BookingOffer;
  /** True straight after rescheduling, to say so. */
  moved?: boolean;
}) {
  return (
    <Card>
      <CardHeader className="items-center text-center">
        <div
          aria-hidden
          className="mx-auto mb-2 flex size-14 items-center justify-center rounded-full bg-emerald-600/10 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400"
        >
          <Check className="size-7" />
        </div>
        <CardTitle>
          <h1 className="text-lg">
            {moved ? "Your appointment has been moved" : "Your appointment is booked"}
          </h1>
        </CardTitle>
        <CardDescription role="status">We&apos;ve texted you these details.</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="flex flex-col gap-4 rounded-3xl bg-muted/60 p-4 text-sm">
          <Detail icon={CalendarDays} label="Date">
            {longDay(slot.starts_at)}
          </Detail>
          <Detail icon={Clock} label="Time">
            {time(slot.starts_at)} to {time(slot.ends_at)}
          </Detail>
          <Detail icon={UserRound} label="With">
            {offer.student_name}, student dentist
          </Detail>
          <Detail icon={MapPin} label="Where">
            Clinic bay {offer.clinic_bay}
          </Detail>
        </dl>
      </CardContent>
      <CardFooter className="flex-col items-stretch gap-2">
        <p className="text-center text-xs text-muted-foreground">Need to change it?</p>
        <Button variant="outline" nativeButton={false} render={<Link href={`/reschedule/${token}`} />}>
          Reschedule
        </Button>
      </CardFooter>
    </Card>
  );
}

/**
 * The patient picks a day, then one of their student's free two-hour slots on
 * it. With `reschedule`, the choice moves the appointment they already have.
 */
export function BookingForm({
  token,
  offer,
  reschedule = false,
}: {
  token: string;
  offer: BookingOffer;
  reschedule?: boolean;
}) {
  const [dayIndex, setDayIndex] = useState(0);
  const [chosen, setChosen] = useState<Slot | null>(null);
  const [booked, setBooked] = useState<Slot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function book() {
    if (!chosen) return;
    setSaving(true);
    setError(null);
    const save = reschedule ? moveAppointment : bookAppointment;
    const result = await save(token, chosen.starts_at).catch(() => ({
      ok: false as const,
      error: "Check your connection and try again.",
    }));
    setSaving(false);
    if (result.ok) {
      setBooked(result.slot);
    } else {
      setError(result.error);
      setChosen(null);
    }
  }

  if (booked) {
    return <Booked token={token} slot={booked} offer={offer} moved={reschedule} />;
  }

  const title = reschedule ? "Reschedule your appointment" : "Book your appointment";
  const current = reschedule ? offer.appointment : null;

  if (offer.days.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>
            <h1>{title}</h1>
          </CardTitle>
          <CardDescription>
            {reschedule
              ? "There are no other free times on your days in the next two weeks. Please call us to change your appointment."
              : "There are no free times on your days in the next two weeks. Our care team will contact you to arrange one."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <StudentSummary offer={offer} />
        </CardContent>
      </Card>
    );
  }

  const day = offer.days[dayIndex];
  const hourOf = (slot: Slot) => Number(HOUR.format(new Date(slot.starts_at)));
  const parts = [
    { label: "Morning", slots: day.slots.filter((slot) => hourOf(slot) < 12) },
    { label: "Afternoon", slots: day.slots.filter((slot) => hourOf(slot) >= 12) },
  ].filter((part) => part.slots.length > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1>{title}</h1>
        </CardTitle>
        <CardDescription>
          {reschedule
            ? "Choose a new day and time. Your current appointment stays as it is until you confirm."
            : "Choose a day and time for your first visit."}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-6">
        <StudentSummary offer={offer} />

        {current && (
          <div className="flex items-center gap-3 text-sm">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <CalendarDays aria-hidden className="size-4" />
            </div>
            <div className="grid leading-tight">
              <span className="text-xs text-muted-foreground">Currently booked</span>
              <span className="font-medium">
                {longDay(current.starts_at)}, {time(current.starts_at)} to {time(current.ends_at)}
              </span>
            </div>
          </div>
        )}

        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium">Day</h2>
          {/* Scrolls sideways when there are more days than fit. */}
          <div className="-mx-(--card-spacing) flex gap-2 overflow-x-auto px-(--card-spacing) pb-1">
            {offer.days.map((option, index) => {
              const selected = index === dayIndex;
              const first = option.slots[0].starts_at;
              return (
                <button
                  key={option.date}
                  type="button"
                  aria-pressed={selected}
                  aria-label={longDay(first)}
                  disabled={saving}
                  onClick={() => {
                    setDayIndex(index);
                    setChosen(null);
                    setError(null);
                  }}
                  className={cn(
                    "flex w-16 shrink-0 flex-col items-center gap-0.5 rounded-3xl border py-2.5 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    selected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background hover:bg-muted",
                  )}
                >
                  <span className={cn("text-xs", !selected && "text-muted-foreground")}>
                    {WEEKDAY.format(new Date(first))}
                  </span>
                  <span className="text-xl leading-none font-semibold tabular-nums">
                    {DAY_NUMBER.format(new Date(first))}
                  </span>
                  <span className={cn("text-xs", !selected && "text-muted-foreground")}>
                    {MONTH.format(new Date(first))}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium">
            Time <span className="font-normal text-muted-foreground">on {longDay(day.slots[0].starts_at)}</span>
          </h2>
          {parts.map((part) => (
            <div key={part.label} className="flex flex-col gap-2">
              <h3 className="text-xs text-muted-foreground">{part.label}</h3>
              <div className="grid grid-cols-3 gap-2">
                {part.slots.map((slot) => {
                  const selected = chosen?.starts_at === slot.starts_at;
                  return (
                    <Button
                      key={slot.starts_at}
                      type="button"
                      variant={selected ? "default" : "outline"}
                      aria-pressed={selected}
                      aria-label={`${time(slot.starts_at)} to ${time(slot.ends_at)}`}
                      disabled={saving}
                      onClick={() => {
                        setChosen(slot);
                        setError(null);
                      }}
                      className="h-auto flex-col gap-0 py-2 tabular-nums"
                    >
                      <span className="text-base font-semibold">{time(slot.starts_at)}</span>
                      <span className={cn("text-xs font-normal", !selected && "text-muted-foreground")}>
                        to {time(slot.ends_at)}
                      </span>
                    </Button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </CardContent>

      <CardFooter className="flex-col items-stretch gap-3">
        <p aria-live="polite" className="text-center text-sm">
          {chosen ? (
            <>
              <span className="font-medium">{longDay(chosen.starts_at)}</span>
              <span className="text-muted-foreground">
                , {time(chosen.starts_at)} to {time(chosen.ends_at)}
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">No time chosen yet</span>
          )}
        </p>
        <Button size="lg" disabled={!chosen || saving} onClick={book}>
          {saving
            ? reschedule
              ? "Moving…"
              : "Booking…"
            : reschedule
              ? "Move appointment"
              : "Book appointment"}
        </Button>
      </CardFooter>
    </Card>
  );
}
