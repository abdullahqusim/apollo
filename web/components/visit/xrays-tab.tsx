"use client";

import { format } from "date-fns";
import { Eye, EyeOff, ScanSearch, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SCAN_FADE_MS, ScanWaves } from "@/components/visit/scan-waves";
import {
  analyseXray,
  deleteXray,
  getXrays,
  uploadXray,
  xrayImageUrl,
  type Appointment,
  type Xray,
  type XrayFinding,
} from "@/lib/api";
import { cn } from "@/lib/utils";

const KINDS = [
  { value: "bitewing", label: "Bitewing" },
  { value: "periapical", label: "Periapical" },
  { value: "panoramic", label: "Panoramic" },
  { value: "occlusal", label: "Occlusal" },
  { value: "other", label: "Other" },
] as const;
const kindLabel = (kind: Xray["kind"]) => KINDS.find((option) => option.value === kind)?.label ?? kind;

/** Matches the limit the API enforces. */
const MAX_BYTES = 12 * 1024 * 1024;

const describe = (xray: Xray) => `${kindLabel(xray.kind)}${xray.note ? `, ${xray.note}` : ""}`;

/**
 * What the detection model can mark: how each kind is worded, and its colour.
 * The colours follow the dental chart, which already draws decay in red and
 * anything at the root in violet. Impacted teeth take the chart's blue. The
 * label is the same tinted pill the app uses for a student's targets.
 */
const FINDINGS: Record<
  XrayFinding["label"],
  { name: string; box: string; fill: string; label: string }
> = {
  caries: {
    name: "Possible caries",
    box: "border-red-400",
    fill: "bg-red-400/20",
    label: "bg-red-100 text-red-800",
  },
  periapical_lesion: {
    name: "Possible periapical lesion",
    box: "border-violet-400",
    fill: "bg-violet-400/20",
    label: "bg-violet-100 text-violet-800",
  },
  impacted_tooth: {
    name: "Impacted tooth",
    box: "border-sky-400",
    fill: "bg-sky-400/20",
    label: "bg-sky-100 text-sky-800",
  },
};
/** A kind the app does not know yet is shown under the model's own name, in neutral grey. */
const lookOf = (finding: XrayFinding) =>
  FINDINGS[finding.label] ?? {
    name: finding.label,
    box: "border-neutral-300",
    fill: "bg-neutral-300/20",
    label: "bg-neutral-100 text-neutral-800",
  };
const percent = (finding: XrayFinding) => `${Math.round(finding.confidence * 100)}%`;

type Box = Pick<XrayFinding, "x" | "y" | "w" | "h">;

/** The area two boxes share, in whatever units they are in. */
function shared(a: Box, b: Box) {
  const width = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

/** True when half or more of the ground two boxes cover between them is common to both. */
function onSameSpot(a: Box, b: Box) {
  const both = shared(a, b);
  return both / (a.w * a.h + b.w * b.h - both) >= 0.5;
}

/** One finding to draw, and how many pixels inside its box the outline goes. */
type Mark = { finding: XrayFinding; inset: number };
/** Pixels between two outlines drawn on the same spot. */
const NESTING = 5;

/**
 * The findings as boxes to draw, each in its own colour with its own label.
 * Biggest first, so a small box inside a big one is drawn on top and can still
 * be pointed at.
 */
function toMarks(findings: XrayFinding[]): Mark[] {
  const kept: XrayFinding[] = [];
  for (const finding of [...findings].sort((a, b) => b.confidence - a.confidence)) {
    // The same kind marked twice on one spot is one finding: the surer one stays.
    const again = kept.some((other) => other.label === finding.label && onSameSpot(other, finding));
    if (!again) kept.push(finding);
  }
  kept.sort((a, b) => b.w * b.h - a.w * a.h);
  return kept.map((finding, index) => ({
    finding,
    // Two kinds on one spot (caries, and a lesion at that tooth's root) would
    // draw one outline over the other, so the second sits a little inside the first.
    inset:
      kept.slice(0, index).filter((other) => onSameSpot(other, finding)).length * NESTING,
  }));
}

/**
 * Where a label hangs off its box: above or below it, or beside it at the top.
 * Either way one of its edges lines up with an edge of the box.
 */
type Corner =
  | "above-left"
  | "below-left"
  | "beside-right"
  | "beside-left"
  | "above-right"
  | "below-right";
/** In order of preference. */
const CORNERS: Corner[] = [
  "above-left",
  "below-left",
  "beside-right",
  "beside-left",
  "above-right",
  "below-right",
];
/** Pixels between a box and its label, and the height of a badge. */
const LABEL_GAP = 4;
const LABEL_HEIGHT = 20;
/**
 * How much worse each step down the order of preference counts, in square
 * pixels of overlap: a label only moves to a less usual place to avoid a real
 * clash, not to save a sliver.
 */
const PREFERENCE = 150;

/**
 * Where a label would sit, in pixels. Its width is an estimate from the length
 * of its text: good enough to keep labels apart, while the browser does the
 * real layout.
 */
function labelBox(finding: XrayFinding, box: Box, corner: Corner): Box {
  const w = `${lookOf(finding).name} ${percent(finding)}`.length * 6.4 + 20;
  const size = { w, h: LABEL_HEIGHT };
  switch (corner) {
    case "beside-right":
      return { ...size, x: box.x + box.w + LABEL_GAP, y: box.y };
    case "beside-left":
      return { ...size, x: box.x - LABEL_GAP - w, y: box.y };
    default:
      return {
        ...size,
        x: corner.endsWith("left") ? box.x : box.x + box.w - w,
        y: corner.startsWith("above")
          ? box.y - LABEL_GAP - LABEL_HEIGHT
          : box.y + box.h + LABEL_GAP,
      };
  }
}

/**
 * Picks where each label hangs off its box: above it on the left, unless that
 * would run off the image, sit on another label or cover another box, in which
 * case the place that does the least of those.
 */
function labelCorners(marks: Mark[], frame: { width: number; height: number }): Corner[] {
  const image = { x: 0, y: 0, w: frame.width, h: frame.height };
  const boxes = marks.map(({ finding }) => ({
    x: finding.x * frame.width,
    y: finding.y * frame.height,
    w: finding.w * frame.width,
    h: finding.h * frame.height,
  }));
  const placed: Box[] = [];
  return marks.map(({ finding }, index) => {
    let best = CORNERS[0];
    let least = Infinity;
    for (const [rank, corner] of CORNERS.entries()) {
      const label = labelBox(finding, boxes[index], corner);
      const offImage = label.w * label.h - shared(label, image);
      const onLabels = placed.reduce((sum, other) => sum + shared(label, other), 0);
      const onBoxes = boxes.reduce(
        (sum, other, at) => (at === index ? sum : sum + shared(label, other)),
        0,
      );
      // Being cut off or unreadable is worse than hiding part of another box.
      const cost = (offImage + onLabels) * 4 + onBoxes + rank * PREFERENCE;
      if (cost < least) {
        best = corner;
        least = cost;
      }
    }
    placed.push(labelBox(finding, boxes[index], best));
    return best;
  });
}

/** Where a label sits for each corner. The margin is `LABEL_GAP`. */
const LABEL_CORNER: Record<Corner, string> = {
  "above-left": "bottom-full left-0 mb-1",
  "below-left": "top-full left-0 mt-1",
  "beside-right": "top-0 left-full ml-1",
  "beside-left": "top-0 right-full mr-1",
  "above-right": "right-0 bottom-full mb-1",
  "below-right": "top-full right-0 mt-1",
};

/**
 * The patient's X-rays: every image on their record, newest first, and a form
 * to add one in this visit. With `locked`, nothing can be added or removed.
 */
export function XraysTab({ appointment, locked }: { appointment: Appointment; locked: boolean }) {
  const [xrays, setXrays] = useState<Xray[] | null>(null);
  const [viewing, setViewing] = useState<Xray | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const patientId = appointment.patient_id;

  useEffect(() => {
    getXrays(patientId)
      .then(setXrays)
      .catch(() => setError("Could not load the X-rays."));
  }, [patientId]);

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const chosen = file.current?.files?.[0];
    if (!chosen) {
      setError("Choose an image file first.");
      return;
    }
    if (chosen.size > MAX_BYTES) {
      setError("That image is over 12 MB. Choose a smaller one.");
      return;
    }
    setUploading(true);
    setError(null);
    uploadXray(patientId, chosen, {
      kind: String(data.get("kind")) as Xray["kind"],
      note: String(data.get("note") ?? "").trim(),
      appointmentId: appointment.id,
    })
      .then((added) => {
        setXrays((current) => [added, ...(current ?? [])]);
        form.reset();
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setUploading(false));
  }

  function remove(xray: Xray) {
    setError(null);
    deleteXray(xray.id)
      .then(() => {
        setXrays((current) => current?.filter((other) => other.id !== xray.id) ?? null);
        setViewing(null);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
  }

  return (
    <div className="flex flex-col gap-4">
      {!locked && (
        <Card>
          <CardHeader>
            <CardTitle>Add an X-ray</CardTitle>
            <CardDescription>A PNG, JPEG or WebP image up to 12 MB.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={upload} className="flex flex-wrap items-center gap-2">
              <Input
                ref={file}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                aria-label="Image file"
                className="min-w-56 flex-1"
              />
              <Select name="kind" defaultValue="panoramic" items={KINDS}>
                <SelectTrigger aria-label="Kind of X-ray" className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {KINDS.map((kind) => (
                    <SelectItem key={kind.value} value={kind.value}>
                      {kind.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                name="note"
                aria-label="Analysis"
                placeholder="Analysis, e.g. caries lower right 6"
                maxLength={200}
                className="min-w-40 flex-1"
              />
              <Button type="submit" disabled={uploading}>
                <Upload aria-hidden />
                {uploading ? "Uploading…" : "Upload"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>X-rays</CardTitle>
        </CardHeader>
        <CardContent>
          {!xrays ? (
            <p className="text-muted-foreground">Loading…</p>
          ) : xrays.length === 0 ? (
            <p className="text-muted-foreground">No X-rays on record.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Image</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Analysis</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {xrays.map((xray) => (
                  <TableRow key={xray.id}>
                    <TableCell className="whitespace-nowrap">
                      {format(new Date(xray.created_at), "d MMM yyyy")}
                      {xray.appointment_id === appointment.id && (
                        <span className="block text-xs text-muted-foreground">This visit</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => setViewing(xray)}
                        aria-label={`View ${describe(xray)}`}
                        className="block h-18 w-24 overflow-hidden rounded-xl bg-black outline-none transition-opacity hover:opacity-85 focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        {/* Served by the API on this machine, so not a case for next/image. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={xrayImageUrl(xray.id)}
                          alt=""
                          loading="lazy"
                          // Fills the frame, cropping a sliver if the film is a different shape.
                          className="size-full object-cover"
                        />
                      </button>
                    </TableCell>
                    <TableCell className="font-medium whitespace-nowrap">
                      {kindLabel(xray.kind)}
                    </TableCell>
                    <TableCell className="w-full whitespace-normal text-muted-foreground">
                      {xray.note || "–"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={viewing !== null} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="sm:max-w-4xl">
          {viewing && (
            <XrayViewer
              // A fresh viewer for each X-ray, so one image's findings never show on the next.
              key={viewing.id}
              xray={viewing}
              locked={locked}
              onAnalysed={(analysed) => {
                setXrays(
                  (current) =>
                    current?.map((other) => (other.id === analysed.id ? analysed : other)) ?? null,
                );
                setViewing(analysed);
              }}
              onDelete={() => remove(viewing)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** How long the tint and waves stay at least, so the waves are seen to pass over. */
const SCAN_MS = 1900;

/**
 * One X-ray at full size. A panoramic image can be run through the detection
 * model, which boxes areas worth a closer look. The boxes stay hidden until
 * asked for, so the student reads the image first and then compares.
 */
function XrayViewer({
  xray,
  locked,
  onAnalysed,
  onDelete,
}: {
  xray: Xray;
  locked: boolean;
  onAnalysed: (xray: Xray) => void;
  onDelete: () => void;
}) {
  // Width over height, known once the image has loaded. The frame is then sized
  // to the image exactly, so the boxes, placed in fractions of it, line up.
  const [shape, setShape] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [analysing, setAnalysing] = useState(false);
  const [scan, setScan] = useState<"off" | "on" | "leaving">("off");
  const [error, setError] = useState<string | null>(null);
  // The box being pointed at; the rest dim.
  const [active, setActive] = useState<number | null>(null);
  // The image's size on screen, which decides where the labels have room.
  const frame = useRef<HTMLDivElement>(null);
  const [frameSize, setFrameSize] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    if (!frame.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setFrameSize({ width: entry.contentRect.width, height: entry.contentRect.height }),
    );
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  const findings = xray.findings;
  const marks = findings ? toMarks(findings) : [];
  const corners = frameSize
    ? labelCorners(marks, frameSize)
    : marks.map((): Corner => "above-left");

  function analyse() {
    setAnalysing(true);
    setScan("on");
    setError(null);
    // The model can answer in under a second; hold the result until the waves
    // have been seen. A failure shows straight away.
    Promise.all([
      analyseXray(xray.id),
      new Promise((resolve) => setTimeout(resolve, SCAN_MS)),
    ])
      .then(([analysed]) => {
        onAnalysed(analysed);
        setRevealed(true);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => {
        setAnalysing(false);
        // The tint fades away while the findings come in, then is taken off.
        setScan("leaving");
        setTimeout(() => setScan("off"), SCAN_FADE_MS);
      });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{describe(xray)}</DialogTitle>
        <DialogDescription>
          Added {format(new Date(xray.created_at), "EEE d MMM yyyy 'at' HH:mm")}
        </DialogDescription>
      </DialogHeader>
      <div className="flex justify-center overflow-hidden rounded-2xl bg-black">
        <div
          ref={frame}
          className="relative w-full"
          style={
            shape
              ? { width: `min(100%, calc(70vh * ${shape}))`, aspectRatio: String(shape) }
              : undefined
          }
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={xrayImageUrl(xray.id)}
            alt={describe(xray)}
            onLoad={(event) =>
              setShape(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight)
            }
            className="block max-h-[70vh] w-full object-contain"
          />
          {scan !== "off" && <ScanWaves leaving={scan === "leaving"} />}
          {revealed &&
            marks.map(({ finding, inset }, index) => {
              const look = lookOf(finding);
              return (
                <div
                  key={index}
                  onMouseEnter={() => setActive(index)}
                  onMouseLeave={() => setActive(null)}
                  className={cn(
                    "absolute animate-in transition-opacity duration-300 fill-mode-backwards fade-in zoom-in-90",
                    active === index && "z-10",
                    active !== null && active !== index && "opacity-30",
                  )}
                  style={{
                    // One after another, from the left, rather than all at once.
                    animationDelay: `${Math.round(finding.x * 400)}ms`,
                    left: `${finding.x * 100}%`,
                    top: `${finding.y * 100}%`,
                    width: `${finding.w * 100}%`,
                    height: `${finding.h * 100}%`,
                  }}
                >
                  {/* One flat line in the finding's colour: no extra strokes, no shadow. */}
                  <div
                    className={cn(
                      "absolute rounded-lg border-2 transition-colors duration-300",
                      look.box,
                      active === index && look.fill,
                    )}
                    style={{ inset }}
                  />
                  {/* The app's own badge, hanging off a corner of the box it names. */}
                  <Badge
                    variant="outline"
                    className={cn(
                      "pointer-events-none absolute z-10 w-max border-transparent",
                      look.label,
                      LABEL_CORNER[corners[index]],
                    )}
                  >
                    {look.name}
                    <span className="tabular-nums opacity-70">{percent(finding)}</span>
                  </Badge>
                </div>
              );
            })}
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {revealed && findings && marks.length === 0 && (
        <p className="text-sm font-medium">The model marked nothing on this image.</p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {findings ? (
          <Button variant="outline" onClick={() => setRevealed((shown) => !shown)}>
            {revealed ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            {revealed ? "Hide model findings" : "Show model findings"}
          </Button>
        ) : xray.kind !== "panoramic" ? (
          <p className="text-sm text-muted-foreground">
            The detection model reads panoramic X-rays only.
          </p>
        ) : (
          !locked && (
            <Button onClick={analyse} disabled={analysing}>
              <ScanSearch aria-hidden />
              {analysing ? "Analysing…" : "Analyse"}
            </Button>
          )
        )}
        {!locked && (
          <Button variant="destructive" className="ml-auto" onClick={onDelete}>
            <Trash2 aria-hidden />
            Delete X-ray
          </Button>
        )}
      </div>
    </>
  );
}
