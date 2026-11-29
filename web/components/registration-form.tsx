"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { registerPatient } from "@/app/register/[token]/actions";
import { DateOfBirthPicker } from "@/components/date-of-birth-picker";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PatientFields } from "@/lib/api";
import { DAYS } from "@/lib/availability";
import { SEXES } from "@/lib/sex";

/** The form a caller fills in, from the link in their text, to create their patient record. */
export function RegistrationForm({
  token,
  phone,
}: {
  token: string;
  /** The number they called from, to save them typing it. */
  phone: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [availability, setAvailability] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const router = useRouter();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // The calendar and checkboxes are not native inputs, so the browser cannot
    // enforce "required" on them.
    if (!dateOfBirth) {
      setError("Choose your date of birth.");
      return;
    }
    if (availability.length === 0) {
      setError("Choose at least one day you can come in.");
      return;
    }
    const email = String(form.get("email")).trim();
    setSaving(true);
    setError(null);
    const result = await registerPatient(token, {
      name: String(form.get("name")),
      date_of_birth: dateOfBirth,
      sex: String(form.get("sex")) as PatientFields["sex"],
      phone: String(form.get("phone")),
      email: email === "" ? null : email,
      address: String(form.get("address")),
      availability,
    }).catch(() => ({ ok: false as const, error: "Check your connection and try again." }));
    if (result.ok && result.canBook) {
      // Straight on to choosing an appointment. The button stays busy until
      // that page takes over.
      router.push(`/book/${token}`);
      return;
    }
    setSaving(false);
    if (result.ok) {
      setDone(true);
    } else {
      setError(result.error);
    }
  }

  if (done) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>
            <h1>Thank you</h1>
          </CardTitle>
          <CardDescription role="status">
            We have your details. Our care team will contact you about an appointment. You can
            close this page.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1>Your details</h1>
        </CardTitle>
        <CardDescription>
          Thanks for calling. Our care team has reviewed your call. Add your details, then choose
          a time for your first appointment. It takes about a minute.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="name">Full name</Label>
            <Input id="name" name="name" required autoComplete="name" />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="date_of_birth">Date of birth</Label>
            <DateOfBirthPicker id="date_of_birth" value={dateOfBirth} onChange={setDateOfBirth} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="sex">Sex</Label>
            <Select name="sex" required items={SEXES}>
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
            <Label htmlFor="phone">Mobile number</Label>
            <Input
              id="phone"
              name="phone"
              type="tel"
              required
              defaultValue={phone}
              autoComplete="tel"
              placeholder="07700 900123"
              aria-describedby="phone-hint"
            />
            <p id="phone-hint" className="text-xs text-muted-foreground">
              A UK mobile. We&apos;ll text your appointment details to it.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Email (optional)</Label>
            <Input id="email" name="email" type="email" autoComplete="email" />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="address">Address</Label>
            <Input id="address" name="address" required autoComplete="street-address" />
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Which days can you come in?</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-3">
              {DAYS.map((day) => (
                <Label key={day.id} className="py-1 font-normal">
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

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <Button type="submit" size="lg" disabled={saving}>
            {saving ? "Saving…" : "Continue"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Your details go only to the dental hospital&apos;s care team.
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
