"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
  createStudent,
  updateStudent,
  type Student,
  type Target,
} from "@/lib/api";

const YEARS = ["1", "2", "3", "4", "5"].map((value) => ({
  value,
  label: `Year ${value}`,
}));

/** Bays are numbered 1 to 50. */
const BAYS = Array.from({ length: 50 }, (_, index) => ({
  value: String(index + 1),
  label: `Bay ${index + 1}`,
}));

/** Creates a student, or edits `student` when one is given. */
export function StudentDialog({
  student,
  targets = [],
  open,
  onOpenChange,
  onSaved,
}: {
  student?: Student;
  /** Clinical targets, offered as focus options when editing. */
  targets?: Target[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (student: Student) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [focus, setFocus] = useState<string[]>(student?.focus ?? []);
  const editing = student !== undefined;

  function changeOpen(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setError(null);
      setFocus(student?.focus ?? []);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fields = {
      name: String(form.get("name")),
      clinic_bay: Number(form.get("clinic_bay")),
      year: Number(form.get("year")),
    };
    setSaving(true);
    setError(null);
    try {
      const saved = editing
        ? await updateStudent(student.id, { ...fields, focus })
        : await createStudent({
            id: Number(form.get("id")),
            ...fields,
            focus: [],
          });
      onSaved(saved);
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
              {editing ? "Edit student" : "Create student"}
            </DialogTitle>
            {!editing && (
              <DialogDescription>
                New students begin with 0 achieved targets.
              </DialogDescription>
            )}
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="id">ID</Label>
              <Input
                id="id"
                name="id"
                required
                disabled={editing}
                defaultValue={student?.id}
                inputMode="numeric"
                pattern="[1-9][0-9]{7}"
                title="8 digits"
                placeholder="12345678"
                autoComplete="off"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                name="name"
                required
                defaultValue={student?.name}
                placeholder="John Doe"
                autoComplete="off"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="year">Year</Label>
              <Select
                name="year"
                defaultValue={String(student?.year ?? 1)}
                items={YEARS}
              >
                <SelectTrigger id="year" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {YEARS.map((year) => (
                    <SelectItem key={year.value} value={year.value}>
                      {year.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="clinic_bay">Clinic bay</Label>
              <Select
                name="clinic_bay"
                defaultValue={student ? String(student.clinic_bay) : undefined}
                required
                items={BAYS}
              >
                <SelectTrigger id="clinic_bay" className="w-full">
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent>
                  {BAYS.map((bay) => (
                    <SelectItem key={bay.value} value={bay.value}>
                      {bay.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {editing && targets.length > 0 && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-sm font-medium">Focus</legend>
                <div className="grid grid-cols-2 gap-2">
                  {targets.map((target) => (
                    <Label key={target.name} className="font-normal">
                      <Checkbox
                        checked={focus.includes(target.name)}
                        onCheckedChange={(checked) =>
                          setFocus((current) =>
                            checked
                              ? [...current, target.name]
                              : current.filter((name) => name !== target.name),
                          )
                        }
                      />
                      {target.label}
                    </Label>
                  ))}
                </div>
              </fieldset>
            )}
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter className="sm:justify-start">
            <Button type="submit" disabled={saving}>
              {editing ? "Save changes" : "Create student"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
