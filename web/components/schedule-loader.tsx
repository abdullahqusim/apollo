"use client";

import dynamic from "next/dynamic";

// The schedule depends on today's date, so it is only rendered in the browser.
const Schedule = dynamic(() => import("@/components/schedule"), { ssr: false });

export function ScheduleLoader() {
  return <Schedule />;
}
