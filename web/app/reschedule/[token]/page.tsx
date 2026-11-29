import { redirect } from "next/navigation";
import { Suspense } from "react";

import { BookingForm, type BookingOffer } from "@/components/booking-form";
import { Notice, PatientShell } from "@/components/patient-shell";
import { API_URL } from "@/lib/api";

export const metadata = {
  title: "Reschedule your appointment | Apollo",
  robots: { index: false },
};

type Params = PageProps<"/reschedule/[token]">["params"];

// The token in the URL is only known per request, so it is read inside Suspense.
async function Reschedule({ params }: { params: Params }) {
  const { token } = await params;

  let offer: BookingOffer | "invalid" | "unavailable" | string;
  try {
    const response = await fetch(`${API_URL}/reschedule/${encodeURIComponent(token)}`, {
      cache: "no-store",
    });
    if (response.ok) {
      offer = (await response.json()) as BookingOffer;
    } else if (response.status === 404) {
      offer = "invalid";
    } else if (response.status === 409) {
      // A short code saying why there is nothing to move.
      offer = await response.text();
    } else {
      offer = "unavailable";
    }
  } catch {
    offer = "unavailable";
  }

  if (typeof offer !== "string") {
    return <BookingForm token={token} offer={offer} reschedule />;
  }
  if (offer === "not_registered") {
    redirect(`/register/${token}`);
  }
  if (offer === "not_booked") {
    // Nothing to move yet: they can book instead.
    redirect(`/book/${token}`);
  }
  if (offer === "invalid") {
    return (
      <Notice title="This link is not valid">
        Please check the link in your text message, or call us again.
      </Notice>
    );
  }
  if (offer === "too_late") {
    return (
      <Notice title="This appointment can no longer be changed here">
        It has already started or finished. Please call us if you need help.
      </Notice>
    );
  }
  if (offer === "no_student") {
    return (
      <Notice title="We have your details">
        Our care team will contact you about an appointment.
      </Notice>
    );
  }
  return <Notice title="Something went wrong">Please try the link again in a few minutes.</Notice>;
}

export default function ReschedulePage({ params }: { params: Params }) {
  return (
    <PatientShell>
      <Suspense>
        <Reschedule params={params} />
      </Suspense>
    </PatientShell>
  );
}
