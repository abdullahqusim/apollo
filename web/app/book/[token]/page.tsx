import { redirect } from "next/navigation";
import { Suspense } from "react";

import { BookingForm, Booked, type BookingOffer } from "@/components/booking-form";
import { Notice, PatientShell } from "@/components/patient-shell";
import { API_URL } from "@/lib/api";

export const metadata = {
  title: "Book your appointment | Apollo",
  robots: { index: false },
};

type Params = PageProps<"/book/[token]">["params"];

// The token in the URL is only known per request, so it is read inside Suspense.
async function Booking({ params }: { params: Params }) {
  const { token } = await params;

  let offer: BookingOffer | "invalid" | "not_registered" | "no_student" | "unavailable";
  try {
    const response = await fetch(`${API_URL}/book/${encodeURIComponent(token)}`, {
      cache: "no-store",
    });
    if (response.ok) {
      offer = await response.json();
    } else if (response.status === 404) {
      offer = "invalid";
    } else if (response.status === 409) {
      offer = (await response.text()) === "not_registered" ? "not_registered" : "no_student";
    } else {
      offer = "unavailable";
    }
  } catch {
    offer = "unavailable";
  }

  if (offer === "not_registered") {
    // They need to give their details before they can book.
    redirect(`/register/${token}`);
  }
  if (offer === "invalid") {
    return (
      <Notice title="This link is not valid">
        Please check the link in your text message, or call us again.
      </Notice>
    );
  }
  if (offer === "unavailable") {
    return (
      <Notice title="Something went wrong">Please try the link again in a few minutes.</Notice>
    );
  }
  if (offer === "no_student") {
    return (
      <Notice title="We have your details">
        Thank you. Our care team will contact you about an appointment.
      </Notice>
    );
  }
  if (offer.appointment) {
    return <Booked token={token} slot={offer.appointment} offer={offer} />;
  }
  return <BookingForm token={token} offer={offer} />;
}

export default function BookPage({ params }: { params: Params }) {
  return (
    <PatientShell>
      <Suspense>
        <Booking params={params} />
      </Suspense>
    </PatientShell>
  );
}
