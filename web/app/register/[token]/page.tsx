import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Notice, PatientShell } from "@/components/patient-shell";
import { RegistrationForm } from "@/components/registration-form";
import { API_URL } from "@/lib/api";

export const metadata = {
  title: "Your details | Apollo",
  robots: { index: false },
};

type Params = PageProps<"/register/[token]">["params"];

// The token in the URL is only known per request, so it is read inside Suspense.
async function Registration({ params }: { params: Params }) {
  const { token } = await params;

  let registration: { done: boolean; phone: string | null } | "invalid" | "unavailable";
  try {
    const response = await fetch(`${API_URL}/register/${encodeURIComponent(token)}`, {
      cache: "no-store",
    });
    registration = response.ok
      ? await response.json()
      : response.status === 404
        ? "invalid"
        : "unavailable";
  } catch {
    registration = "unavailable";
  }

  if (registration === "invalid") {
    return (
      <Notice title="This link is not valid">
        Please check the link in your text message, or call us again.
      </Notice>
    );
  }
  if (registration === "unavailable") {
    return (
      <Notice title="Something went wrong">
        Please try the link again in a few minutes.
      </Notice>
    );
  }
  if (registration.done) {
    // Their next step is choosing an appointment, which has its own page.
    redirect(`/book/${token}`);
  }
  return <RegistrationForm token={token} phone={registration.phone ?? ""} />;
}

export default function RegisterPage({ params }: { params: Params }) {
  return (
    <PatientShell>
      <Suspense>
        <Registration params={params} />
      </Suspense>
    </PatientShell>
  );
}
