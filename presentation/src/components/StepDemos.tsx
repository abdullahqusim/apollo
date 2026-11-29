import React, { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AudioLines,
  CalendarClock,
  Check,
  Cpu,
  Database,
  FileText,
  GraduationCap,
  LayoutDashboard,
  MousePointer2,
  Phone,
  RotateCcw,
  ScanLine,
  Server,
  Smartphone,
  type LucideIcon,
} from 'lucide-react'
import { MinimalWave, Typed, cn, easeSnappy, useSteps } from './SlidePrimitives'

/* -------------------------------------------------------------------------- */
/*  00 · Hero: Pulsing phone orb with floating call, summary & assignment     */
/* -------------------------------------------------------------------------- */

const ORB_WAVE_BARS = [
  0.35, 0.7, 0.5, 0.9, 0.6, 1, 0.45, 0.8, 0.55, 0.95, 0.4, 0.75, 0.6, 0.85, 0.5, 0.3,
]

function OrbWaveform() {
  return (
    <div aria-hidden className="mt-2.5 flex h-8 w-full items-center gap-[3px]">
      {ORB_WAVE_BARS.map((height, bar) => (
        <motion.span
          key={bar}
          className="h-full flex-1 origin-center rounded-full bg-sky-600"
          animate={{
            scaleY: [height * 0.4, height, height * 0.55, height * 0.9, height * 0.4],
          }}
          transition={{
            duration: 1.1 + (bar % 5) * 0.13,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
      ))}
    </div>
  )
}

export function CallOrb() {
  return (
    <div className="relative mx-auto h-[27rem] w-[27rem]">
      {/* Expanding concentric pulse rings, dead-centered */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        {[0, 1, 2].map((ring) => (
          <motion.span
            key={ring}
            aria-hidden
            className="absolute h-36 w-36 rounded-full border border-sky-600/35 bg-sky-600/[0.04]"
            initial={{ scale: 1, opacity: 0 }}
            animate={{ scale: [1, 3], opacity: [0.65, 0] }}
            transition={{ duration: 3.6, repeat: Infinity, delay: ring * 1.2, ease: 'easeOut' }}
          />
        ))}

        {/* Central ringing phone */}
        <motion.div
          className="relative flex h-36 w-36 items-center justify-center rounded-full bg-sky-600 text-white shadow-2xl shadow-sky-600/30"
          initial={{ scale: 0.65, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.55, delay: 0.12, ease: easeSnappy }}
        >
          <motion.div
            animate={{ rotate: [0, -12, 12, -8, 8, 0] }}
            transition={{ duration: 1, repeat: Infinity, repeatDelay: 2.6, delay: 0.9 }}
          >
            <Phone className="h-14 w-14 stroke-[1.75]" aria-hidden />
          </motion.div>
        </motion.div>
      </div>

      {/* Floating 1: Top-right live call + full-width waveform */}
      <OrbTile className="top-2 right-0 w-56" delay={0.3} drift={7}>
        <div className="flex items-center justify-between text-xs text-zinc-500">
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-600" />
            New call
          </span>
          <span className="tabular-nums">02:14</span>
        </div>
        <OrbWaveform />
      </OrbTile>

      {/* Floating 2: Lower-left summary */}
      <OrbTile className="top-[18.5rem] -left-16 w-60" delay={0.48} drift={-9}>
        <div className="flex items-center justify-between">
          <span className="text-xs text-zinc-500">Summary</span>
          <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-sky-600">
            Fillings
          </span>
        </div>
        <p className="mt-1.5 text-sm leading-snug text-zinc-950">
          Lost a filling from an upper tooth two days ago. Little pain.
        </p>
      </OrbTile>

      {/* Floating 3: Bottom-right assigned student */}
      <OrbTile className="right-0 bottom-0 w-56" delay={0.64} drift={8}>
        <div className="text-xs text-zinc-500">Assigned to</div>
        <div className="mt-0.5 text-sm font-medium text-zinc-950">Amara Osei, year 4</div>
        <div className="mt-2.5 flex items-center justify-between text-xs text-zinc-500">
          <span>Fillings</span>
          <span className="tabular-nums">9 / 25</span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
          <motion.div
            className="h-full rounded-full bg-sky-600"
            initial={{ width: 0 }}
            animate={{ width: '36%' }}
            transition={{ duration: 0.75, delay: 0.8, ease: easeSnappy }}
          />
        </div>
      </OrbTile>
    </div>
  )
}

function OrbTile({
  className,
  delay,
  drift,
  children,
}: {
  className: string
  delay: number
  drift: number
  children: React.ReactNode
}) {
  return (
    <motion.div
      className={cn('absolute', className)}
      initial={{ opacity: 0, scale: 0.85, y: 16 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.6, delay, ease: easeSnappy }}
    >
      <motion.div
        className="rounded-3xl bg-white p-4 shadow-xl ring-1 ring-zinc-950/[0.06]"
        animate={{ y: [0, drift, 0] }}
        transition={{ duration: 5 + Math.abs(drift) / 4, repeat: Infinity, ease: 'easeInOut' }}
      >
        {children}
      </motion.div>
    </motion.div>
  )
}

/* -------------------------------------------------------------------------- */
/*  01 · Call: Live voice intake transcript                                   */
/* -------------------------------------------------------------------------- */

const TRANSCRIPT = [
  { from: 'agent', text: "You've reached the dental hospital's new-patient line. How can we help?" },
  { from: 'caller', text: "A filling fell out of a top tooth two days ago. It doesn't really hurt." },
  { from: 'agent', text: "Got it, I'll pass that straight on. Which mobile should we text?" },
  { from: 'caller', text: '07700 900123.' },
] as const

const CALL_BEATS = [350, 1250, 2300, 3250, 4100] as const

export function CallStepDemo() {
  const [run, setRun] = useState(0)
  return <CallStepInner key={run} onReplay={() => setRun((r) => r + 1)} />
}

function CallStepInner({ onReplay }: { onReplay: () => void }) {
  const step = useSteps(CALL_BEATS)
  const on = (b: number) => step > b
  const ended = on(4)

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6">
      <div className="flex items-center justify-between border-b border-zinc-100 pb-4">
        <MinimalWave active={!ended} />
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-zinc-400">
            {ended ? 'Ended · 0:48' : 'Listening'}
          </span>
          <button
            type="button"
            onClick={onReplay}
            aria-label="Replay call demo"
            className="p-1 text-zinc-300 transition-colors hover:text-zinc-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-5 flex min-h-[14.5rem] flex-col gap-2.5">
        {TRANSCRIPT.map((line, i) =>
          on(i) ? (
            <motion.p
              key={i}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: easeSnappy }}
              className={cn(
                'max-w-[86%] rounded-2xl px-4 py-2.5 text-sm leading-snug',
                line.from === 'agent'
                  ? 'self-start rounded-bl-sm bg-zinc-100 text-zinc-700'
                  : 'self-end rounded-br-sm bg-sky-600 text-white',
              )}
            >
              {line.text}
            </motion.p>
          ) : null,
        )}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  02 · Triage: Local LLM summary + human approval                           */
/* -------------------------------------------------------------------------- */

const REASONING =
  'Lost filling, upper tooth, two days, little pain. Strip phone number from summary. Category: fillings.'
const SUMMARY =
  'Lost a filling from an upper tooth two days ago. Little pain. Requesting first assessment.'

const TRIAGE_BEATS = [300, 1950, 3550, 4150, 4850] as const

export function TriageStepDemo() {
  const [run, setRun] = useState(0)
  return <TriageStepInner key={run} onReplay={() => setRun((r) => r + 1)} />
}

function TriageStepInner({ onReplay }: { onReplay: () => void }) {
  const step = useSteps(TRIAGE_BEATS)
  const on = (b: number) => step > b
  const approved = on(4)

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6">
      <div className="flex items-center justify-between border-b border-zinc-100 pb-3.5">
        <span className="font-mono text-xs text-sky-600">gpt-oss:20b · Ollama (local)</span>
        <button
          type="button"
          onClick={onReplay}
          aria-label="Replay triage demo"
          className="p-1 text-zinc-300 transition-colors hover:text-zinc-700"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-4 space-y-4">
        <div>
          <p className="font-mono text-[11px] tracking-wider text-zinc-400 uppercase">Reasoning</p>
          <p className="mt-1 min-h-[2.75rem] font-mono text-xs leading-relaxed text-zinc-500">
            {on(0) ? <Typed text={REASONING} charsPerSecond={62} /> : null}
          </p>
        </div>

        <div>
          <p className="font-mono text-[11px] tracking-wider text-zinc-400 uppercase">Summary</p>
          <p className="mt-1 min-h-[2.75rem] text-sm leading-snug text-zinc-950">
            {on(1) ? <Typed text={SUMMARY} charsPerSecond={56} /> : null}
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-zinc-100 pt-4">
          <div className="flex items-center gap-6 text-xs">
            <div>
              <span className="text-zinc-400">Category</span>
              <p className="mt-0.5 font-medium text-zinc-950">{on(2) ? 'Fillings' : '...'}</p>
            </div>
            <div>
              <span className="text-zinc-400">Text to</span>
              <p className="mt-0.5 font-mono font-medium text-zinc-950">
                {on(2) ? '··· 900123' : '...'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <div
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors duration-200',
                  approved
                    ? 'bg-zinc-950 text-white'
                    : 'bg-sky-600 text-white',
                )}
              >
                {approved ? <Check className="h-3.5 w-3.5 text-sky-400" /> : null}
                {approved ? 'Approved' : 'Approve'}
              </div>

              <AnimatePresence>
                {on(3) && !approved ? (
                  <motion.span
                    aria-hidden
                    className="pointer-events-none absolute top-1/2 left-1/2 text-zinc-950 drop-shadow-sm"
                    initial={{ opacity: 0, x: 56, y: 36 }}
                    animate={{ opacity: 1, x: 0, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.45, ease: easeSnappy }}
                  >
                    <MousePointer2 className="h-4 w-4 fill-white" />
                  </motion.span>
                ) : null}
              </AnimatePresence>
            </div>

            <div className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-500">
              Deny
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  03 · Match: Deterministic competency allocation                           */
/* -------------------------------------------------------------------------- */

const MINIMUM = 25
const STUDENTS = [
  { name: 'Amara Osei', meta: 'Year 4 · Fillings', passes: 9, out: null },
  { name: 'Tom Whitfield', meta: 'Year 4 · Fillings', passes: 18, out: 'fewer to go' },
  { name: 'Priya Nair', meta: 'Year 3 · Extractions', passes: 4, out: 'not a focus' },
  { name: 'Leo Zhang', meta: 'Year 5 · Fillings', passes: 25, out: 'minimum met' },
] as const

const MATCH_BEATS = [350, 1450, 2350, 3150] as const

export function MatchStepDemo() {
  const [run, setRun] = useState(0)
  return <MatchStepInner key={run} onReplay={() => setRun((r) => r + 1)} />
}

function MatchStepInner({ onReplay }: { onReplay: () => void }) {
  const step = useSteps(MATCH_BEATS)
  const on = (b: number) => step > b

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6">
      <div className="flex items-center justify-between border-b border-zinc-100 pb-3.5">
        <span className="font-mono text-xs text-zinc-500">
          Fillings · {MINIMUM} graded passes required
        </span>
        <button
          type="button"
          onClick={onReplay}
          aria-label="Replay match demo"
          className="p-1 text-zinc-300 transition-colors hover:text-zinc-700"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-4 space-y-2.5">
        {STUDENTS.map((student) => {
          const faded =
            student.out !== null && (student.out === 'fewer to go' ? on(2) : on(1))
          const chosen = student.out === null && on(3)
          const pct = (student.passes / MINIMUM) * 100

          return (
            <motion.div
              key={student.name}
              animate={{ opacity: faded ? 0.35 : 1 }}
              transition={{ duration: 0.35 }}
              className={cn(
                'grid grid-cols-12 items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors duration-300',
                chosen ? 'border-sky-600/40 bg-sky-50/70' : 'border-transparent',
              )}
            >
              <div className="col-span-4">
                <p className="text-sm font-medium text-zinc-950">{student.name}</p>
                <p className="text-[11px] text-zinc-400">{student.meta}</p>
              </div>

              <div className="col-span-4">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                  <motion.div
                    className={cn('h-full rounded-full', chosen ? 'bg-sky-600' : 'bg-sky-600/55')}
                    initial={{ width: 0 }}
                    animate={{ width: on(0) ? `${pct}%` : '0%' }}
                    transition={{ duration: 0.75, ease: easeSnappy }}
                  />
                </div>
              </div>

              <div className="col-span-4 flex items-center justify-end gap-2 text-right">
                {chosen ? (
                  <motion.span
                    initial={{ opacity: 0, x: 6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.28, ease: easeSnappy }}
                    className="font-mono text-xs font-semibold text-sky-600"
                  >
                    Matched
                  </motion.span>
                ) : faded ? (
                  <span className="font-mono text-[11px] text-zinc-400">{student.out}</span>
                ) : (
                  <span className="font-mono text-xs text-zinc-500 tabular-nums">
                    {student.passes} / {MINIMUM}
                  </span>
                )}
              </div>
            </motion.div>
          )
        })}
      </div>

      <div className="mt-4 h-7 border-t border-zinc-100 pt-3">
        {on(3) ? (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3 }}
            className="font-mono text-xs text-zinc-600"
          >
            <span className="text-zinc-400">reason:</span> focuses on fillings, 16 still to go
          </motion.p>
        ) : null}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  04 · Schedule: Instant diary sync & closed feedback loop                  */
/* -------------------------------------------------------------------------- */

const SCHEDULE_STEPS = [
  'Booking link texted to caller',
  'Patient picks Tuesday 10:00 in Amara Osei’s diary',
  'Supervisor grades visit, updating the next allocation',
]

const SCHEDULE_BEATS = [300, 1050, 1850] as const

export function ScheduleStepDemo() {
  const [run, setRun] = useState(0)
  return <ScheduleStepInner key={run} onReplay={() => setRun((r) => r + 1)} />
}

function ScheduleStepInner({ onReplay }: { onReplay: () => void }) {
  const step = useSteps(SCHEDULE_BEATS)
  const on = (b: number) => step > b

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-zinc-200 bg-white p-5">
        <div className="mb-3 flex items-center justify-between">
          <span className="font-mono text-xs text-zinc-400">Apollo · Tuesday diary</span>
          <button
            type="button"
            onClick={onReplay}
            aria-label="Replay schedule demo"
            className="p-1 text-zinc-300 transition-colors hover:text-zinc-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex h-11 items-center px-4 font-mono text-xs text-zinc-300">
            09:00 · Open
          </div>

          <div className="relative h-14">
            {on(1) ? (
              <motion.div
                initial={{ opacity: 0, y: -10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.34, ease: easeSnappy }}
                className="flex h-full items-center justify-between rounded-xl border border-sky-600/50 bg-sky-50/70 px-4"
              >
                <div>
                  <p className="text-sm font-semibold text-zinc-950">
                    10:00 · Fillings assessment
                  </p>
                  <p className="text-xs text-sky-600">Amara Osei · Editable by reception</p>
                </div>
                <span className="font-mono text-xs text-sky-600">Synced</span>
              </motion.div>
            ) : (
              <div className="flex h-full items-center rounded-xl border border-dashed border-zinc-200 px-4 font-mono text-xs text-zinc-300">
                10:00 · Awaiting patient selection...
              </div>
            )}
          </div>

          <div className="flex h-11 items-center px-4 font-mono text-xs text-zinc-300">
            11:00 · Open
          </div>
        </div>
      </div>

      <ul className="space-y-2 pl-1">
        {SCHEDULE_STEPS.map((line, i) => (
          <motion.li
            key={line}
            initial={{ opacity: 0.25 }}
            animate={{ opacity: on(i) ? 1 : 0.25 }}
            transition={{ duration: 0.25 }}
            className="flex items-center gap-2.5 text-sm text-zinc-600"
          >
            <Check
              className={cn(
                'h-3.5 w-3.5 shrink-0 transition-colors',
                on(i) ? 'text-sky-600' : 'text-zinc-300',
              )}
            />
            {line}
          </motion.li>
        ))}
      </ul>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  05 · Off-the-Grid: Real system architecture SVG                           */
/* -------------------------------------------------------------------------- */

const BOX_W = 166
const BOX_H = 54

type NodeBox = { x: number; y: number; icon: LucideIcon; name: string; sub: string }

const CLOUD_NODES: NodeBox[] = [
  { x: 28, y: 62, icon: Smartphone, name: 'Caller', sub: 'any phone' },
  { x: 28, y: 170, icon: Phone, name: 'Twilio', sub: 'number & texts' },
  { x: 28, y: 278, icon: AudioLines, name: 'ElevenLabs', sub: 'voice agent' },
]

const API_NODE: NodeBox = { x: 332, y: 170, icon: Server, name: 'API', sub: 'Rust, Axum' }

const LOCAL_NODES: NodeBox[] = [
  { x: 558, y: 62, icon: Cpu, name: 'gpt-oss:20b', sub: 'Ollama' },
  { x: 558, y: 170, icon: Database, name: 'Postgres', sub: 'records' },
  { x: 558, y: 278, icon: LayoutDashboard, name: 'Apollo', sub: 'staff app, live' },
]

const FLOW_LINKS: {
  d: string
  label?: string
  at?: [number, number]
  anchor?: 'middle' | 'end'
}[] = [
  { d: 'M111 116 V170' },
  { d: 'M111 224 V278' },
  {
    d: 'M194 305 C 270 305, 258 210, 332 210',
    label: 'post-call webhook',
    at: [262, 332],
  },
  {
    d: 'M332 184 C 284 184, 256 197, 194 197',
    label: 'texts',
    at: [262, 173],
  },
  {
    d: 'M498 184 C 532 184, 526 89, 558 89',
    label: 'transcript',
    at: [520, 128],
    anchor: 'end',
  },
  { d: 'M498 197 H558' },
  {
    d: 'M498 210 C 532 210, 526 305, 558 305',
    label: 'live events',
    at: [520, 276],
    anchor: 'end',
  },
]

export function ArchitectureDiagram() {
  return (
    <svg
      viewBox="0 0 752 362"
      preserveAspectRatio="xMidYMid meet"
      className="h-auto w-full max-w-4xl"
      role="img"
      aria-label="Cloud handles the phone call through Twilio and ElevenLabs; records, local Ollama model, Postgres, Rust API, and Apollo all run on-device."
    >
      {/* Cloud zone */}
      <rect
        x="8"
        y="8"
        width="206"
        height="346"
        rx="20"
        fill="#fafafa"
        stroke="#d4d4d8"
        strokeWidth="1.25"
        strokeDasharray="5 5"
      />
      <text x="28" y="38" className="fill-zinc-400 font-mono text-[11px] font-medium">
        CLOUD · THE CALL
      </text>

      {/* Local on-device zone */}
      <rect
        x="308"
        y="8"
        width="436"
        height="346"
        rx="20"
        fill="#f0f9ff"
        fillOpacity="0.65"
        stroke="#7dd3fc"
        strokeWidth="1.25"
      />
      <text x="332" y="38" className="fill-sky-600 font-mono text-[11px] font-semibold">
        ON-DEVICE · RECORDS &amp; REASONING
      </text>

      {/* Flowing connectors */}
      {FLOW_LINKS.map((link) => (
        <g key={link.d}>
          <path d={link.d} fill="none" stroke="#bae6fd" strokeWidth="1.75" />
          <path
            d={link.d}
            fill="none"
            stroke="#0284c7"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeDasharray="4 12"
            className="animate-flow"
          />
          {link.label && link.at ? (
            <text
              x={link.at[0]}
              y={link.at[1]}
              textAnchor={link.anchor ?? 'middle'}
              className="fill-zinc-400 font-mono text-[10px]"
            >
              {link.label}
            </text>
          ) : null}
        </g>
      ))}

      {/* Nodes */}
      {[...CLOUD_NODES, API_NODE, ...LOCAL_NODES].map((box, i) => (
        <motion.g
          key={box.name}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.04 * i, ease: easeSnappy }}
        >
          <rect
            x={box.x}
            y={box.y}
            width={BOX_W}
            height={BOX_H}
            rx="14"
            fill="#ffffff"
            stroke="#e4e4e7"
            strokeWidth="1.25"
          />
          <box.icon
            x={box.x + 16}
            y={box.y + BOX_H / 2 - 9}
            width={18}
            height={18}
            className="text-sky-600"
            aria-hidden
          />
          <text
            x={box.x + 46}
            y={box.y + 24}
            className="fill-zinc-950 font-sans text-[13px] font-semibold"
          >
            {box.name}
          </text>
          <text x={box.x + 46} y={box.y + 40} className="fill-zinc-400 font-mono text-[10.5px]">
            {box.sub}
          </text>
        </motion.g>
      ))}
    </svg>
  )
}

/* -------------------------------------------------------------------------- */
/*  06 · Roadmap: Core Apollo CRM + built and upcoming AI modules             */
/* -------------------------------------------------------------------------- */

const ROADMAP_ITEMS: {
  icon: LucideIcon
  status: string
  name: string
  detail: string
  state: 'built' | 'poc' | 'planned'
}[] = [
  {
    icon: LayoutDashboard,
    status: 'Built',
    name: 'Apollo Core',
    detail: '24/7 intake, local triage, and competency scheduling.',
    state: 'built',
  },
  {
    icon: FileText,
    status: 'Built',
    name: 'Clinical Notes',
    detail: 'Structured visit notes saved to patient profiles.',
    state: 'built',
  },
  {
    icon: ScanLine,
    status: 'Proof of Concept',
    name: 'AI X-Ray Analysis',
    detail: 'Radiograph findings surfaced in the patient record.',
    state: 'poc',
  },
  {
    icon: CalendarClock,
    status: 'Next',
    name: 'Recall & Follow-up',
    detail: 'Automated post-visit check-ins and reminders.',
    state: 'planned',
  },
  {
    icon: GraduationCap,
    status: 'Next',
    name: 'Cohort Tracker',
    detail: 'School-wide student competency analytics.',
    state: 'planned',
  },
]

export function EcosystemDiagram() {
  return (
    <div className="space-y-8">
      {/* Horizontal timeline rail: solid sky through Proof of Concept, dashed after */}
      <div className="relative hidden grid-cols-5 items-center md:grid">
        <div className="pointer-events-none absolute top-1/2 right-[10%] left-[10%] -translate-y-1/2">
          <div className="h-px w-full border-t border-dashed border-zinc-300" />
          <motion.div
            className="absolute top-0 left-0 h-[2px] -translate-y-[0.5px] bg-sky-600"
            initial={{ width: '0%' }}
            animate={{ width: '50%' }}
            transition={{ duration: 0.65, delay: 0.15, ease: easeSnappy }}
          />
        </div>

        {ROADMAP_ITEMS.map((item, i) => {
          const isDone = item.state !== 'planned'
          return (
            <div key={item.name} className="relative z-10 flex justify-center">
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.3, delay: 0.06 + i * 0.05, ease: easeSnappy }}
                className={cn(
                  'flex h-10 w-10 items-center justify-center rounded-full border bg-white',
                  item.state === 'poc'
                    ? 'border-sky-600 bg-sky-600 text-white shadow-md shadow-sky-600/20'
                    : isDone
                      ? 'border-sky-600 text-sky-600'
                      : 'border-zinc-200 text-zinc-400',
                )}
              >
                <item.icon className="h-4 w-4" aria-hidden />
              </motion.div>
            </div>
          )
        })}
      </div>

      {/* Five roadmap columns */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-5">
        {ROADMAP_ITEMS.map((item, i) => (
          <motion.div
            key={item.name}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, delay: 0.1 + i * 0.05, ease: easeSnappy }}
            className={cn(
              'rounded-2xl border p-4',
              item.state === 'poc'
                ? 'border-sky-600/50 bg-sky-50/70'
                : item.state === 'built'
                  ? 'border-zinc-200 bg-white'
                  : 'border-dashed border-zinc-200 bg-zinc-50/50',
            )}
          >
            <p
              className={cn(
                'font-mono text-[10.5px] tracking-wider uppercase',
                item.state === 'planned' ? 'text-zinc-400' : 'font-semibold text-sky-600',
              )}
            >
              {item.status}
            </p>
            <p
              className={cn(
                'font-display mt-2 text-sm font-semibold leading-snug',
                item.state === 'planned' ? 'text-zinc-600' : 'text-zinc-950',
              )}
            >
              {item.name}
            </p>
            <p
              className={cn(
                'mt-1.5 text-xs leading-relaxed',
                item.state === 'planned' ? 'text-zinc-400' : 'text-zinc-500',
              )}
            >
              {item.detail}
            </p>
          </motion.div>
        ))}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  07 · Slide 14: Full-screen visual architecture & platform blueprint       */
/* -------------------------------------------------------------------------- */

export function PlatformBlueprint() {
  return (
    <div className="mx-auto flex w-full max-w-[90rem] flex-col gap-4 text-left">
      {/* Top header strip */}
      <div className="flex items-end justify-between border-b border-zinc-200 pb-3.5">
        <div className="flex items-baseline gap-4">
          <h2 className="font-display text-3xl font-bold tracking-[-0.03em] text-zinc-950">
            Apollo
          </h2>
          <p className="text-sm text-sky-600">Filling the gaps in dental care.</p>
        </div>
        <p className="font-mono text-[11px] tracking-[0.18em] text-zinc-400 uppercase">
          System Overview · Questions?
        </p>
      </div>

      {/* Row 1: 3-stage live workflow with embedded micro-diagrams */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        {/* Stage 01: Voice Intake */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.05, ease: easeSnappy }}
          className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 lg:col-span-4"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-sky-600 uppercase">
              01 · 24/7 Voice Intake
            </span>
            <Phone className="h-4 w-4 text-zinc-400" aria-hidden />
          </div>

          <div className="my-4 rounded-xl border border-zinc-100 bg-zinc-50/70 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="scale-90 origin-left">
                <MinimalWave active />
              </div>
              <div className="flex items-center gap-1.5 font-mono text-[10px] text-zinc-500">
                <span>Caller</span>
                <span className="text-sky-600">→</span>
                <span>Twilio</span>
                <span className="text-sky-600">→</span>
                <span>ElevenLabs</span>
              </div>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-zinc-500">
            Answers at any hour. Captures symptoms and callback mobile with zero personal info.
          </p>
        </motion.div>

        {/* Stage 02: Local Triage + HITL */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.1, ease: easeSnappy }}
          className="flex flex-col justify-between rounded-2xl border border-sky-600/35 bg-sky-50/60 p-5 lg:col-span-4"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-sky-600 uppercase">
              02 · Local Triage &amp; Human Gate
            </span>
            <Cpu className="h-4 w-4 text-sky-600" aria-hidden />
          </div>

          <div className="my-4 flex items-center justify-between gap-2 rounded-xl border border-sky-600/20 bg-white px-3.5 py-3">
            <div className="space-y-1">
              <p className="font-mono text-[10px] text-sky-600">gpt-oss:20b · Ollama</p>
              <div className="flex flex-wrap gap-1 font-mono text-[10px] text-zinc-600">
                <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5">
                  summary
                </span>
                <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5">
                  category
                </span>
                <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5">
                  mobile
                </span>
              </div>
            </div>
            <span className="font-mono text-xs text-sky-600">→</span>
            <div className="flex shrink-0 flex-col gap-1 text-center font-mono text-[10px]">
              <span className="rounded-md bg-sky-600 px-2.5 py-1 font-semibold text-white">
                Approve
              </span>
              <span className="rounded-md border border-zinc-200 px-2.5 py-0.5 text-zinc-400">
                Deny
              </span>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-zinc-600">
            Untrusted transcript schema-checked in Rust. Clinician inspects reasoning before action.
          </p>
        </motion.div>

        {/* Stage 03: Deterministic Allocation & Diary Sync */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.15, ease: easeSnappy }}
          className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 lg:col-span-4"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-sky-600 uppercase">
              03 · Plain-Rule Match &amp; Sync
            </span>
            <GraduationCap className="h-4 w-4 text-zinc-400" aria-hidden />
          </div>

          <div className="my-4 space-y-2 rounded-xl border border-zinc-100 bg-zinc-50/70 px-3.5 py-3">
            {[
              { name: 'Amara Osei', fill: '36%', active: true, tag: '9/25 · Matched' },
              { name: 'Tom Whitfield', fill: '72%', active: false, tag: '18/25' },
              { name: 'Leo Zhang', fill: '100%', active: false, tag: '25/25' },
            ].map((row) => (
              <div key={row.name} className="grid grid-cols-12 items-center gap-2 text-[10px]">
                <span
                  className={cn(
                    'col-span-4 truncate',
                    row.active ? 'font-semibold text-zinc-950' : 'text-zinc-400',
                  )}
                >
                  {row.name}
                </span>
                <div className="col-span-4 h-1.5 overflow-hidden rounded-full bg-zinc-200/80">
                  <div
                    className={cn('h-full rounded-full', row.active ? 'bg-sky-600' : 'bg-zinc-300')}
                    style={{ width: row.fill }}
                  />
                </div>
                <span
                  className={cn(
                    'col-span-4 text-right font-mono',
                    row.active ? 'font-semibold text-sky-600' : 'text-zinc-400',
                  )}
                >
                  {row.tag}
                </span>
              </div>
            ))}
          </div>

          <p className="text-xs leading-relaxed text-zinc-500">
            Assigns student with most passes remaining. Patient self-books via SMS; grades close the
            loop.
          </p>
        </motion.div>
      </div>

      {/* Row 2: Off-the-Grid Architecture SVG + Modular Clinic Ecosystem */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        {/* Left: Compact live architecture flow SVG */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.2, ease: easeSnappy }}
          className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 lg:col-span-7"
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-zinc-950 uppercase">
              Off-the-Grid Architecture
            </span>
            <span className="font-mono text-[10px] text-zinc-400">
              Records and reasoning stay on hospital hardware
            </span>
          </div>

          <svg
            viewBox="0 0 700 180"
            preserveAspectRatio="xMidYMid meet"
            className="h-auto w-full"
            role="img"
            aria-label="Cloud handles voice and SMS through Twilio and ElevenLabs; Rust API, Ollama gpt-oss:20b, Postgres, and Apollo run locally on-device."
          >
            {/* Cloud enclosure */}
            <rect
              x="4"
              y="6"
              width="172"
              height="168"
              rx="14"
              fill="#fafafa"
              stroke="#d4d4d8"
              strokeWidth="1.2"
              strokeDasharray="4 4"
            />
            <text x="18" y="26" className="fill-zinc-400 font-mono text-[9.5px]">
              CLOUD · CALL ONLY
            </text>

            {/* Local enclosure */}
            <rect
              x="252"
              y="6"
              width="444"
              height="168"
              rx="14"
              fill="#f0f9ff"
              fillOpacity="0.65"
              stroke="#7dd3fc"
              strokeWidth="1.2"
            />
            <text x="268" y="26" className="fill-sky-600 font-mono text-[9.5px] font-semibold">
              ON-DEVICE · RECORDS &amp; REASONING
            </text>

            {/* Animated connectors */}
            {[
              { d: 'M176 72 H268', label: 'webhook', lx: 214, ly: 64 },
              { d: 'M268 124 H176', label: 'SMS link', lx: 214, ly: 140 },
              { d: 'M424 88 C 462 88, 462 56, 500 56' },
              { d: 'M424 98 H500' },
              { d: 'M424 108 C 462 108, 462 140, 500 140' },
            ].map((l) => (
              <g key={l.d}>
                <path d={l.d} fill="none" stroke="#bae6fd" strokeWidth="1.5" />
                <path
                  d={l.d}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeDasharray="4 10"
                  className="animate-flow"
                />
                {l.label ? (
                  <text
                    x={l.lx}
                    y={l.ly}
                    textAnchor="middle"
                    className="fill-zinc-400 font-mono text-[9px]"
                  >
                    {l.label}
                  </text>
                ) : null}
              </g>
            ))}

            {/* Cloud boxes */}
            {[
              { x: 18, y: 44, name: 'Twilio', sub: 'Phone & SMS' },
              { x: 18, y: 108, name: 'ElevenLabs', sub: 'Voice agent' },
            ].map((b) => (
              <g key={b.name}>
                <rect
                  x={b.x}
                  y={b.y}
                  width="144"
                  height="46"
                  rx="10"
                  fill="#ffffff"
                  stroke="#e4e4e7"
                />
                <text x={b.x + 12} y={b.y + 20} className="fill-zinc-950 font-sans text-[11.5px] font-semibold">
                  {b.name}
                </text>
                <text x={b.x + 12} y={b.y + 35} className="fill-zinc-400 font-mono text-[9.5px]">
                  {b.sub}
                </text>
              </g>
            ))}

            {/* Rust API central node */}
            <rect x="268" y="64" width="156" height="68" rx="12" fill="#ffffff" stroke="#0284c7" strokeWidth="1.25" />
            <text x="282" y="92" className="fill-zinc-950 font-sans text-[12px] font-semibold">
              Rust / Axum API
            </text>
            <text x="282" y="109" className="fill-sky-600 font-mono text-[9.5px]">
              Guardrails · Rules · SSE
            </text>

            {/* On-device right column */}
            {[
              { y: 38, name: 'gpt-oss:20b', sub: 'Ollama (local LLM)' },
              { y: 80, name: 'Postgres', sub: 'Patients & targets' },
              { y: 122, name: 'Apollo UI', sub: 'Live clinic CRM' },
            ].map((b) => (
              <g key={b.name}>
                <rect
                  x="500"
                  y={b.y}
                  width="180"
                  height="36"
                  rx="9"
                  fill="#ffffff"
                  stroke="#e4e4e7"
                />
                <text x="512" y={b.y + 16} className="fill-zinc-950 font-sans text-[11px] font-semibold">
                  {b.name}
                </text>
                <text x="512" y={b.y + 29} className="fill-zinc-400 font-mono text-[9px]">
                  {b.sub}
                </text>
              </g>
            ))}
          </svg>
        </motion.div>

        {/* Right: Modular Clinic Ecosystem & Roadmap */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.25, ease: easeSnappy }}
          className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 lg:col-span-5"
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-zinc-950 uppercase">
              Modular Clinic Ecosystem
            </span>
            <span className="font-mono text-[10px] text-sky-600">Built + Next</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/50 p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold text-sky-600 uppercase">
                  Built
                </span>
                <FileText className="h-3.5 w-3.5 text-sky-600" aria-hidden />
              </div>
              <p className="mt-2 text-xs font-semibold text-zinc-950">Clinical Notes</p>
              <p className="mt-0.5 text-[11px] text-zinc-500">Visit records in profile</p>
            </div>

            <div className="rounded-xl border border-sky-600/45 bg-sky-50/70 p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold text-sky-600 uppercase">
                  Proof of Concept
                </span>
                <ScanLine className="h-3.5 w-3.5 text-sky-600" aria-hidden />
              </div>
              <p className="mt-2 text-xs font-semibold text-zinc-950">AI X-Ray Analysis</p>
              <p className="mt-0.5 text-[11px] text-zinc-600">Radiograph findings in CRM</p>
            </div>

            <div className="rounded-xl border border-dashed border-zinc-200 bg-white p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] text-zinc-400 uppercase">Next</span>
                <CalendarClock className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
              </div>
              <p className="mt-2 text-xs font-semibold text-zinc-700">Recall &amp; Follow-up</p>
              <p className="mt-0.5 text-[11px] text-zinc-400">Automated check-ins</p>
            </div>

            <div className="rounded-xl border border-dashed border-zinc-200 bg-white p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] text-zinc-400 uppercase">Next</span>
                <GraduationCap className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
              </div>
              <p className="mt-2 text-xs font-semibold text-zinc-700">Cohort Tracker</p>
              <p className="mt-0.5 text-[11px] text-zinc-400">School-wide analytics</p>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  )
}
