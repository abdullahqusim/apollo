"use server";

import { API_URL, type PatientFields } from "@/lib/api";

export type RegistrationFields = Omit<PatientFields, "student_id">;
export type RegistrationResult =
  | { ok: true; /** A student was assigned, so they can go on to book. */ canBook: boolean }
  | { ok: false; error: string };

const TRY_AGAIN = "We could not save your details. Please try again in a few minutes.";

/**
 * Creates the caller's patient record. It runs on the web server, so a
 * patient's phone only ever talks to the website, never to the API.
 */
export async function registerPatient(
  token: string,
  fields: RegistrationFields,
): Promise<RegistrationResult> {
  try {
    const response = await fetch(`${API_URL}/register/${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fields),
      cache: "no-store",
    });
    if (response.ok) {
      const { can_book } = (await response.json()) as { can_book: boolean };
      return { ok: true, canBook: can_book };
    }
    // 400, 404 and 409 carry a message written for the person filling in the form.
    const message = [400, 404, 409].includes(response.status) ? await response.text() : "";
    return { ok: false, error: message || TRY_AGAIN };
  } catch {
    return { ok: false, error: TRY_AGAIN };
  }
}
