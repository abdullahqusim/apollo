import { Suspense } from "react";

import { VisitRecord } from "@/components/visit/visit-record";

export const metadata = { title: "Appointment | Apollo" };

type Params = PageProps<"/appointments/[id]">["params"];

// The ID in the URL is only known per request, so it is read inside Suspense.
async function Record({ params }: { params: Params }) {
  const { id } = await params;
  return <VisitRecord id={id} />;
}

export default function AppointmentPage({ params }: { params: Params }) {
  return (
    <Suspense>
      <Record params={params} />
    </Suspense>
  );
}
