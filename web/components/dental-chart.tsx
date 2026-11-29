"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { getChart, setTooth, type ChartTooth, type ToothCondition } from "@/lib/api";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Teeth
// ---------------------------------------------------------------------------

// Stored the FDI way (quadrant, then position out from the midline, e.g. 16),
// shown the way the clinic reads them: 8 to 1 and 1 to 8 in each quadrant.
// Each row reads as you look at the patient, so their right is on your left.
const UPPER_RIGHT = [18, 17, 16, 15, 14, 13, 12, 11];
const UPPER_LEFT = [21, 22, 23, 24, 25, 26, 27, 28];
const LOWER_RIGHT = [48, 47, 46, 45, 44, 43, 42, 41];
const LOWER_LEFT = [31, 32, 33, 34, 35, 36, 37, 38];

const QUADRANT = ["", "Upper right", "Upper left", "Lower left", "Lower right"];
const POSITION = [
  "",
  "central incisor",
  "lateral incisor",
  "canine",
  "first premolar",
  "second premolar",
  "first molar",
  "second molar",
  "third molar",
];
const quadrantOf = (tooth: number) => QUADRANT[Math.floor(tooth / 10)];
const positionOf = (tooth: number) => tooth % 10;
/** "Upper right 6" */
const shortName = (tooth: number) => `${quadrantOf(tooth)} ${positionOf(tooth)}`;

type Kind = "incisor" | "canine" | "premolar" | "molar";
const kindOf = (tooth: number): Kind => {
  const position = positionOf(tooth);
  return position <= 2 ? "incisor" : position === 3 ? "canine" : position <= 5 ? "premolar" : "molar";
};

/**
 * The outline of each kind of tooth. Side views are drawn as an upper tooth
 * (root at the top, crown at the bottom) on a 40 by 84 grid and flipped for the
 * lower arch; `canals` are the lines drawn down the roots once root treated.
 * Biting-surface views are on a 40 by 40 grid.
 */
const SHAPE: Record<
  Kind,
  { root: string; crown: string; canals: string; top: string; grooves: string }
> = {
  incisor: {
    root: "M15 46 C15 30 17.5 12 20 5 C22.5 12 25 30 25 46 Z",
    crown: "M13.5 46 C11 57 10.5 69 13 76 Q20 80 27 76 C29.5 69 29 57 26.5 46 Z",
    canals: "M20 44 L20 13",
    top: "M7 20 C7 13 33 13 33 20 C33 27 7 27 7 20 Z",
    grooves: "M11 20 H29",
  },
  canine: {
    root: "M15 44 C15 27 17.5 9 20 2 C22.5 9 25 27 25 44 Z",
    crown: "M13 44 C10 55 10.5 66 20 80 C29.5 66 30 55 27 44 Z",
    canals: "M20 42 L20 10",
    top: "M20 8 Q31 13 30 22 Q28 32 20 33 Q12 32 10 22 Q9 13 20 8 Z",
    grooves: "M20 13 V27",
  },
  premolar: {
    root: "M15 46 C15 32 17.5 15 20 9 C22.5 15 25 32 25 46 Z",
    crown:
      "M12 46 C8.5 56 9.5 69 13.5 75 Q17 78.5 20 74 Q23 78.5 26.5 75 C30.5 69 31.5 56 28 46 Z",
    canals: "M20 44 L20 16",
    top: "M20 7 C28 7 31 13 31 20 C31 27 28 33 20 33 C12 33 9 27 9 20 C9 13 12 7 20 7 Z",
    grooves: "M14 20 Q20 16.5 26 20",
  },
  molar: {
    root: "M9 46 C7.5 30 9.5 15 13 10 C16 15 18 28 20 39 C22 28 24 15 27 10 C30.5 15 32.5 30 31 46 Z",
    crown:
      "M7.5 46 C4 56 5 69 9 75 Q13 78.5 16.5 74.5 Q20 77.5 23.5 74.5 Q27 78.5 31 75 C35 69 36 56 32.5 46 Z",
    canals: "M14 44 L13 17 M26 44 L27 17",
    top: "M8 9 Q20 4 32 9 Q37 20 32 31 Q20 36 8 31 Q3 20 8 9 Z",
    grooves: "M11 20 Q20 16.5 29 20 M20 11 Q18 20 20 29",
  },
};

// ---------------------------------------------------------------------------
// Conditions
// ---------------------------------------------------------------------------

/**
 * Each condition is drawn onto the tooth in a different way as well as a
 * different colour, so the chart can be read without telling colours apart.
 */
const CONDITIONS: { value: ToothCondition; label: string; swatch: string; how: string }[] = [
  { value: "sound", label: "Sound", swatch: "", how: "" },
  { value: "decay", label: "Decay", swatch: "fill-red-500", how: "Red dot" },
  { value: "filled", label: "Filled", swatch: "fill-sky-600", how: "Blue square" },
  { value: "crown", label: "Crown", swatch: "fill-amber-400", how: "Gold crown" },
  { value: "root_treated", label: "Root treated", swatch: "stroke-violet-600", how: "Purple canal" },
  { value: "to_extract", label: "To extract", swatch: "stroke-orange-500", how: "Orange cross" },
  { value: "missing", label: "Missing", swatch: "", how: "Dashed outline" },
];
const LABEL = Object.fromEntries(CONDITIONS.map((condition) => [condition.value, condition.label]));

const OUTLINE = "stroke-foreground/40";

/** The side view of a tooth, with its condition drawn on. */
function SideView({
  tooth,
  condition,
  className,
}: {
  tooth: number;
  condition: ToothCondition;
  className?: string;
}) {
  const shape = SHAPE[kindOf(tooth)];
  const lower = Math.floor(tooth / 10) >= 3;
  const missing = condition === "missing";
  return (
    <svg viewBox="0 0 40 84" aria-hidden className={className}>
      {/* Lower teeth are the same drawing upside down: crown up, roots down. */}
      <g
        transform={lower ? "translate(0 84) scale(1 -1)" : undefined}
        strokeWidth={1.25}
        strokeLinejoin="round"
        strokeLinecap="round"
        strokeDasharray={missing ? "2.5 2.5" : undefined}
        className={cn(OUTLINE, missing && "opacity-60")}
      >
        <path d={shape.root} className={missing ? "fill-none" : "fill-foreground/10"} />
        <path
          d={shape.crown}
          className={
            missing ? "fill-none" : condition === "crown" ? "fill-amber-300 stroke-amber-600" : "fill-background"
          }
        />
        {condition === "root_treated" && (
          <path d={shape.canals} strokeWidth={2.25} className="fill-none stroke-violet-600" />
        )}
        {condition === "to_extract" && (
          <path d="M8 10 L32 76 M32 10 L8 76" strokeWidth={2.5} className="fill-none stroke-orange-500" />
        )}
      </g>
    </svg>
  );
}

/** The biting surface of a tooth, with its condition drawn on. */
function TopView({
  tooth,
  condition,
  className,
}: {
  tooth: number;
  condition: ToothCondition;
  className?: string;
}) {
  const shape = SHAPE[kindOf(tooth)];
  const missing = condition === "missing";
  return (
    <svg viewBox="0 0 40 40" aria-hidden className={className}>
      <g
        strokeWidth={1.25}
        strokeLinejoin="round"
        strokeLinecap="round"
        strokeDasharray={missing ? "2.5 2.5" : undefined}
        className={cn(OUTLINE, missing && "opacity-60")}
      >
        <path
          d={shape.top}
          className={
            missing ? "fill-none" : condition === "crown" ? "fill-amber-300 stroke-amber-600" : "fill-background"
          }
        />
        {!missing && condition !== "decay" && condition !== "filled" && (
          <path d={shape.grooves} className="fill-none" />
        )}
        {condition === "decay" && <circle cx={20} cy={20} r={5.5} className="fill-red-500 stroke-red-700" />}
        {condition === "filled" && (
          <rect x={14.5} y={14.5} width={11} height={11} rx={2.5} className="fill-sky-600 stroke-sky-800" />
        )}
        {condition === "root_treated" && (
          <circle cx={20} cy={20} r={2.75} className="fill-violet-600 stroke-none" />
        )}
        {condition === "to_extract" && (
          <path d="M11 11 L29 29 M29 11 L11 29" strokeWidth={2.5} className="fill-none stroke-orange-500" />
        )}
      </g>
    </svg>
  );
}

// ---------------------------------------------------------------------------
// One tooth: its column on the chart and the menu that edits it
// ---------------------------------------------------------------------------

function Tooth({
  tooth,
  entry,
  readOnly,
  onSave,
}: {
  tooth: number;
  entry?: ChartTooth;
  /** Shown but not editable. */
  readOnly: boolean;
  onSave: (tooth: number, condition: ToothCondition, note: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [condition, setCondition] = useState<ToothCondition>("sound");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = entry?.condition ?? "sound";
  const lower = Math.floor(tooth / 10) >= 3;

  function changeOpen(next: boolean) {
    setOpen(next);
    if (next) {
      // Start each edit from what is on the chart now.
      setCondition(current);
      setNote(entry?.note ?? "");
      setError(null);
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await onSave(tooth, condition, condition === "sound" ? "" : note);
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  }

  const number = (
    <span
      className={cn(
        "text-sm font-semibold tabular-nums",
        current === "sound" ? "text-muted-foreground" : "text-foreground",
      )}
    >
      {positionOf(tooth)}
    </span>
  );
  // The biting surfaces of both arches face the midline, so the lower arch is
  // drawn in the opposite order to the upper.
  const side = <SideView tooth={tooth} condition={current} className="h-16 w-full" />;
  const top = <TopView tooth={tooth} condition={current} className="h-8 w-full" />;

  const label = `${shortName(tooth)}, ${POSITION[positionOf(tooth)]}: ${LABEL[current]}${entry?.note ? `, ${entry.note}` : ""}`;
  const drawing = lower ? (
    <>
      {top}
      {side}
      {number}
    </>
  ) : (
    <>
      {number}
      {side}
      {top}
    </>
  );

  if (readOnly) {
    return (
      <div role="img" aria-label={label} className="flex w-full flex-col items-center gap-1.5 px-0.5 py-1.5">
        {drawing}
      </div>
    );
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger
        aria-label={label}
        className={cn(
          "flex w-full flex-col items-center gap-1.5 rounded-xl px-0.5 py-1.5 outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
          // Like a selected tooth on a paper chart: boxed while it is being edited.
          open && "bg-muted ring-2 ring-primary",
        )}
      >
        {drawing}
      </PopoverTrigger>
      <PopoverContent className="w-64 gap-3">
        <PopoverTitle>
          {shortName(tooth)}
          <span className="block text-xs font-normal text-muted-foreground capitalize">
            {POSITION[positionOf(tooth)]}
          </span>
        </PopoverTitle>
        <div role="radiogroup" aria-label="Condition" className="grid grid-cols-2 gap-1.5">
          {CONDITIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={condition === option.value}
              onClick={() => setCondition(option.value)}
              className={cn(
                "flex items-center gap-1.5 rounded-2xl border py-1 pr-2 pl-1 text-left text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                condition === option.value
                  ? "border-primary ring-1 ring-primary"
                  : "border-border hover:bg-muted",
              )}
            >
              <TopView tooth={16} condition={option.value} className="size-7 shrink-0" />
              {option.label}
            </button>
          ))}
        </div>
        {condition !== "sound" && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`tooth-note-${tooth}`} className="text-xs">
              Note (optional)
            </Label>
            <Input
              id={`tooth-note-${tooth}`}
              value={note}
              maxLength={500}
              onChange={(event) => setNote(event.target.value)}
              onKeyDown={(event) => event.key === "Enter" && save()}
              placeholder="e.g. mesial surface"
            />
          </div>
        )}
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        <Button size="sm" disabled={saving} onClick={save}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------------------
// The chart
// ---------------------------------------------------------------------------

/** "Upper right 6: decay, mesial surface" for every tooth that is not sound. */
export function chartFindings(teeth: ChartTooth[]): { tooth: number; text: string }[] {
  return teeth.map((entry) => ({
    tooth: entry.tooth,
    text: `${shortName(entry.tooth)}: ${LABEL[entry.condition].toLowerCase()}${entry.note ? `, ${entry.note}` : ""}`,
  }));
}

/**
 * A patient's dental chart: click a tooth to record its condition. With
 * `readOnly`, it only shows what is recorded.
 */
export function DentalChart({
  patientId,
  readOnly = false,
}: {
  patientId: string;
  readOnly?: boolean;
}) {
  const [teeth, setTeeth] = useState<ChartTooth[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getChart(patientId)
      .then(setTeeth)
      .catch(() => setError("Could not load the chart."));
  }, [patientId]);

  async function save(tooth: number, condition: ToothCondition, note: string) {
    setTeeth(await setTooth(patientId, tooth, condition, note));
  }

  if (error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {error}
      </p>
    );
  }
  if (!teeth) {
    return <p className="text-sm text-muted-foreground">Loading chart…</p>;
  }

  const byTooth = new Map(teeth.map((entry) => [entry.tooth, entry]));
  const half = (numbers: number[]) => (
    <div className="grid flex-1 grid-cols-8">
      {numbers.map((tooth) => (
        <Tooth
          key={tooth}
          tooth={tooth}
          entry={byTooth.get(tooth)}
          readOnly={readOnly}
          onSave={save}
        />
      ))}
    </div>
  );
  // The line down the middle is the patient's midline.
  const arch = (right: number[], left: number[]) => (
    <div className="flex items-stretch">
      {half(right)}
      <div aria-hidden className="mx-1.5 w-px bg-border" />
      {half(left)}
    </div>
  );
  const findings = chartFindings(teeth.filter((entry) => entry.note));

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto pb-1">
        <div className="mx-auto flex w-full max-w-3xl min-w-[29rem] flex-col">
          {arch(UPPER_RIGHT, UPPER_LEFT)}
          {/* The line between the arches, marked with the patient's right and left. */}
          <div className="flex items-center gap-2 py-1 text-sm font-semibold text-muted-foreground">
            <span title="Patient's right">R</span>
            <div aria-hidden className="h-px flex-1 bg-border" />
            <span title="Patient's left">L</span>
          </div>
          {arch(LOWER_RIGHT, LOWER_LEFT)}
        </div>
      </div>

      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        {CONDITIONS.filter((condition) => condition.value !== "sound").map((condition) => (
          <li key={condition.value} className="flex items-center gap-1">
            <TopView tooth={16} condition={condition.value} className="size-6" />
            {condition.label}
          </li>
        ))}
      </ul>

      {findings.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
          {findings.map((finding) => (
            <li key={finding.tooth}>{finding.text}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
