"use server";

import { API_URL } from "@/lib/api";

export type Slot = { starts_at: string; ends_at: string };
export type BookingResult = { ok: true; slot: Slot } | { ok: false; error: string };

const TRY_AGAIN = "We could not do that. Please try again in a few minutes.";

/** Posts the chosen start time to the API and turns its answer into a result. */
async function choose(path: string, startsAt: string): Promise<BookingResult> {
  try {
    const response = await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ starts_at: startsAt }),
      cache: "no-store",
    });
    if (response.ok) {
      return { ok: true, slot: (await response.json()) as Slot };
    }
    // 404 and 409 carry a message written for the patient, or a short code.
    const message = [404, 409].includes(response.status) ? await response.text() : "";
    if (message === "too_late" || message === "not_booked") {
      return { ok: false, error: "This appointment can no longer be changed here. Please call us." };
    }
    return { ok: false, error: message || TRY_AGAIN };
  } catch {
    return { ok: false, error: TRY_AGAIN };
  }
}

// Both run on the web server, so a patient's phone only ever talks to the
// website, never to the API.

/** Books the chosen slot as the patient's first appointment. */
export async function bookAppointment(token: string, startsAt: string): Promise<BookingResult> {
  return choose(`/book/${encodeURIComponent(token)}`, startsAt);
}

/** Moves the patient's appointment to the chosen slot. */
export async function moveAppointment(token: string, startsAt: string): Promise<BookingResult> {
  return choose(`/reschedule/${encodeURIComponent(token)}`, startsAt);
}
