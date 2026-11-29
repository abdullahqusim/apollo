import { Suspense } from "react";

import { PatientRecord } from "@/components/patient-record";

export const metadata = { title: "Patient | Apollo" };

type Params = PageProps<"/patients/[id]">["params"];

// The ID in the URL is only known per request, so it is read inside Suspense.
async function Record({ params }: { params: Params }) {
  const { id } = await params;
  return <PatientRecord id={id} />;
}

export default function PatientPage({ params }: { params: Params }) {
  return (
    <Suspense>
      <Record params={params} />
    </Suspense>
  );
}
