"use client";

import { useState, type FormEvent } from "react";

import { DateOfBirthPicker } from "@/components/date-of-birth-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createPatient,
  updatePatient,
  type Patient,
  type PatientFields,
  type Student,
} from "@/lib/api";

import { DAYS } from "@/lib/availability";
import { SEXES } from "@/lib/sex";

type StudentItem = { value: number; label: string };

/** Creates a patient, or edits `patient` when one is given. */
export function PatientDialog({
  patient,
  students,
  open,
  onOpenChange,
  onSaved,
}: {
  patient?: Patient;
  /** Students the patient can be assigned to. */
  students: Student[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (patient: Patient) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [dateOfBirth, setDateOfBirth] = useState(patient?.date_of_birth ?? "");
  const [availability, setAvailability] = useState<string[]>(
    patient?.availability ?? [],
  );
  const [saving, setSaving] = useState(false);
  const editing = patient !== undefined;
  const studentItems: StudentItem[] = students.map((student) => ({
    value: student.id,
    label: student.name,
  }));
  // The chosen student, or null for unassigned.
  const [studentId, setStudentId] = useState<number | null>(
    patient?.student_id ?? null,
  );

  function changeOpen(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setError(null);
      setAvailability(patient?.availability ?? []);
      setDateOfBirth(patient?.date_of_birth ?? "");
      setStudentId(patient?.student_id ?? null);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // The calendar is not a native input, so the browser cannot enforce "required".
    if (!dateOfBirth) {
      setError("Date of birth is required.");
      return;
    }
    if (availability.length === 0) {
      setError("Choose at least one available day.");
      return;
    }
    const email = String(form.get("email")).trim();
    const fields: PatientFields = {
      name: String(form.get("name")),
      date_of_birth: dateOfBirth,
      sex: String(form.get("sex")) as PatientFields["sex"],
      phone: String(form.get("phone")),
      email: email === "" ? null : email,
      address: String(form.get("address")),
      availability,
      student_id: studentId,
    };
    setSaving(true);
    setError(null);
    try {
      onSaved(
        editing
          ? await updatePatient(patient.id, fields)
          : await createPatient(fields),
      );
      changeOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit patient" : "Create patient"}
            </DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                name="name"
                required
                defaultValue={patient?.name}
                placeholder="Jane Doe"
                autoComplete="off"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="date_of_birth">Date of birth</Label>
              <DateOfBirthPicker
                id="date_of_birth"
                value={dateOfBirth}
                onChange={setDateOfBirth}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="sex">Sex</Label>
              <Select
                name="sex"
                defaultValue={patient?.sex}
                required
                items={SEXES}
              >
                <SelectTrigger id="sex" className="w-full">
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent>
                  {SEXES.map((sex) => (
                    <SelectItem key={sex.value} value={sex.value}>
                      {sex.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="phone">Phone</Label>
              <Input
                id="phone"
                name="phone"
                type="tel"
                required
                defaultValue={patient?.phone}
                placeholder="07700 900123"
                autoComplete="off"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">Email (optional)</Label>
              <Input
                id="email"
                name="email"
                type="email"
                defaultValue={patient?.email ?? ""}
                placeholder="jane@example.com"
                autoComplete="off"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="address">Address</Label>
              <Input
                id="address"
                name="address"
                required
                defaultValue={patient?.address}
                placeholder="1 Example Road, Sheffield S1 1AA"
                autoComplete="off"
              />
            </div>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">Availability</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {DAYS.map((day) => (
                  <Label key={day.id} className="font-normal">
                    <Checkbox
                      aria-label={day.long}
                      checked={availability.includes(day.id)}
                      onCheckedChange={(checked) =>
                        setAvailability((current) =>
                          checked
                            ? [...current, day.id]
                            : current.filter((other) => other !== day.id),
                        )
                      }
                    />
                    {day.short}
                  </Label>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-col gap-2">
              <Label htmlFor="student_id">Student</Label>
              <Combobox
                items={studentItems}
                value={
                  studentItems.find((item) => item.value === studentId) ?? null
                }
                onValueChange={(item: StudentItem | null) =>
                  setStudentId(item?.value ?? null)
                }
              >
                <ComboboxInput
                  id="student_id"
                  className="w-full"
                  placeholder="Unassigned"
                  showClear
                />
                <ComboboxContent>
                  <ComboboxEmpty>No students found.</ComboboxEmpty>
                  <ComboboxList>
                    {(item: StudentItem) => (
                      <ComboboxItem key={item.value} value={item}>
                        {item.label}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter className="sm:justify-start">
            <Button type="submit" disabled={saving}>
              {editing ? "Save changes" : "Create patient"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
