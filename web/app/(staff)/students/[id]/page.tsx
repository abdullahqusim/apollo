import { notFound } from "next/navigation";
import { Suspense } from "react";

import { StudentRecord } from "@/components/student-record";

export const metadata = { title: "Student | Apollo" };

type Params = PageProps<"/students/[id]">["params"];

// The ID in the URL is only known per request, so it is read inside Suspense.
async function Record({ params }: { params: Params }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  return <StudentRecord id={id} />;
}

export default function StudentPage({ params }: { params: Params }) {
  return (
    <Suspense>
      <Record params={params} />
    </Suspense>
  );
}
