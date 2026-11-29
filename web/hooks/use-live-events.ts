"use client";

import { useEffect } from "react";

import { API_URL } from "@/lib/api";

/** Sent when something happens on the patient's side: a call, a registration, a booking. */
const PATIENT_EVENTS = ["call"];

/**
 * Runs `onChange` whenever the API reports one of the named events on its live
 * stream, so a page can reload what it shows without the user refreshing.
 * `onChange` must keep the same identity between renders (use `useCallback`).
 */
export function useLiveEvents(onChange: () => void, names: string[] = PATIENT_EVENTS) {
  useEffect(() => {
    const events = new EventSource(`${API_URL}/events`);
    for (const name of names) {
      events.addEventListener(name, onChange);
    }
    return () => events.close();
  }, [onChange, names]);
}
