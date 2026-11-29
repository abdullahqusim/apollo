import React from 'react'
import { motion } from 'framer-motion'
import { Phone } from 'lucide-react'
import { Fade, Hairline, Reveal, easeSnappy } from '../components/SlidePrimitives'
import {
  ArchitectureDiagram,
  CallOrb,
  CallStepDemo,
  EcosystemDiagram,
  MatchStepDemo,
  PlatformBlueprint,
  ScheduleStepDemo,
  TriageStepDemo,
} from '../components/StepDemos'

export interface SlideDef {
  id: string
  title: string
  demoStep?: 0 | 1 | 2 | 3
  wide?: boolean
  render: () => React.ReactNode
}

export const SLIDES: SlideDef[] = [
  {
    id: 'title',
    title: 'Apollo',
    render: () => (
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-16 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6">
          <Reveal>
            <h1 className="font-display text-6xl leading-[1.1] font-bold tracking-[-0.035em] text-zinc-950 sm:text-7xl">
              Apollo
            </h1>
          </Reveal>
          <Reveal delay={0.05}>
            <p className="text-xl leading-snug font-normal tracking-[-0.015em] text-sky-600 sm:text-2xl">
              Filling the gaps in dental care.
            </p>
          </Reveal>
        </div>

        <div className="lg:col-span-6">
          <CallOrb />
        </div>
      </div>
    ),
  },

  {
    id: 'motivation',
    title: 'Motivation',
    render: () => (
      <div className="mx-auto w-full max-w-4xl">
        <div className="space-y-1.5">
          <Reveal>
            <p className="font-display text-4xl leading-[1.14] font-bold tracking-[-0.03em] text-zinc-950 sm:text-6xl">
              There are people
            </p>
          </Reveal>
          <Reveal delay={0.05}>
            <p className="font-display text-4xl leading-[1.14] font-bold tracking-[-0.03em] text-zinc-950 sm:text-6xl">
              suffering right now
            </p>
          </Reveal>
          <Reveal delay={0.1}>
            <p className="font-display text-4xl leading-[1.14] font-bold tracking-[-0.03em] text-sky-600 sm:text-6xl">
              that don&apos;t have to be.
            </p>
          </Reveal>
        </div>
      </div>
    ),
  },

  {
    id: 'paradox',
    title: 'The Paradox',
    render: () => (
      <div className="mx-auto w-full max-w-5xl space-y-14">
        <Reveal>
          <h2 className="font-display text-3xl leading-[1.16] font-semibold tracking-[-0.025em] text-zinc-950 sm:text-5xl">
            Not a shortage of care.{' '}
            <span className="text-sky-600">A scheduling bottleneck.</span>
          </h2>
        </Reveal>

        <div className="space-y-9">
          <Hairline delay={0.05} />

          <div className="grid grid-cols-1 gap-10 md:grid-cols-3">
            {[
              {
                who: 'Patients',
                pain: 'Paper forms and 2+ year waits.',
                relief: 'One 24/7 phone call and a text to book.',
              },
              {
                who: 'Student dentists',
                pain: 'Empty chairs and stalled targets.',
                relief: 'Matched to the procedures they need to qualify.',
              },
              {
                who: 'Reception',
                pain: 'Manual triage and allocation.',
                relief: 'One-click approval on local summaries.',
              },
            ].map((col, i) => (
              <Fade key={col.who} delay={0.08 + i * 0.05} className="space-y-3">
                <p className="font-mono text-xs tracking-wider text-zinc-400 uppercase">
                  {col.who}
                </p>
                <p className="font-display text-2xl leading-snug font-semibold tracking-tight text-zinc-950">
                  {col.pain}
                </p>
                <p className="text-sm leading-relaxed text-sky-600">{col.relief}</p>
              </Fade>
            ))}
          </div>
        </div>
      </div>
    ),
  },

  {
    id: 'demo-call',
    title: '01 · Call',
    demoStep: 0,
    render: () => (
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-12 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <Reveal>
            <h2 className="font-display text-4xl leading-[1.14] font-bold tracking-[-0.03em] text-zinc-950 sm:text-5xl">
              24/7 voice intake.
            </h2>
          </Reveal>
          <Fade delay={0.06}>
            <p className="text-base leading-relaxed text-zinc-500">
              A voice agent answers at any hour, collects symptoms and a callback number, and never
              takes personal info.
            </p>
          </Fade>
        </div>

        <Fade delay={0.08} className="lg:col-span-7">
          <CallStepDemo />
        </Fade>
      </div>
    ),
  },

  {
    id: 'demo-triage',
    title: '02 · Triage',
    demoStep: 1,
    render: () => (
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-12 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <Reveal>
            <h2 className="font-display text-4xl leading-[1.14] font-bold tracking-[-0.03em] text-zinc-950 sm:text-5xl">
              The model drafts. A person decides.
            </h2>
          </Reveal>
          <Fade delay={0.06}>
            <p className="text-base leading-relaxed text-zinc-500">
              A local model summarises the transcript and picks a category. Personal details stay
              out, and staff approve every call.
            </p>
          </Fade>
        </div>

        <Fade delay={0.08} className="lg:col-span-7">
          <TriageStepDemo />
        </Fade>
      </div>
    ),
  },

  {
    id: 'demo-match',
    title: '03 · Match',
    demoStep: 2,
    render: () => (
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-12 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <Reveal>
            <h2 className="font-display text-4xl leading-[1.14] font-bold tracking-[-0.03em] text-zinc-950 sm:text-5xl">
              Plain rules, not a model.
            </h2>
          </Reveal>
          <Fade delay={0.06}>
            <p className="text-base leading-relaxed text-zinc-500">
              Deterministic rules pick the student focused on that procedure with the most graded
              passes still to go, so every match has a clear reason.
            </p>
          </Fade>
        </div>

        <Fade delay={0.08} className="lg:col-span-7">
          <MatchStepDemo />
        </Fade>
      </div>
    ),
  },

  {
    id: 'demo-schedule',
    title: '04 · Schedule',
    demoStep: 3,
    render: () => (
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-12 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <Reveal>
            <h2 className="font-display text-4xl leading-[1.14] font-bold tracking-[-0.03em] text-zinc-950 sm:text-5xl">
              Straight into Apollo.
            </h2>
          </Reveal>
          <Fade delay={0.06}>
            <p className="text-base leading-relaxed text-zinc-500">
              The patient chooses a time from a texted link. It lands straight in Apollo&apos;s
              diary, and supervisor grades close the loop.
            </p>
          </Fade>
        </div>

        <Fade delay={0.08} className="lg:col-span-7">
          <ScheduleStepDemo />
        </Fade>
      </div>
    ),
  },

  {
    id: 'off-the-grid',
    title: 'Off the Grid',
    render: () => (
      <div className="mx-auto w-full max-w-5xl space-y-10">
        <Reveal>
          <h2 className="font-display text-3xl leading-[1.16] font-bold tracking-[-0.03em] text-zinc-950 sm:text-5xl">
            The call uses the cloud.{' '}
            <span className="text-sky-600">Records and reasoning don&apos;t.</span>
          </h2>
        </Reveal>

        <Fade delay={0.08} className="flex justify-center">
          <ArchitectureDiagram />
        </Fade>
      </div>
    ),
  },

  {
    id: 'live-demo',
    title: 'Now the real thing',
    render: () => (
      <div className="mx-auto flex w-full max-w-4xl flex-col items-center text-center">
        <div className="relative mb-10 flex h-20 w-20 items-center justify-center">
          {[0, 1].map((ring) => (
            <motion.span
              key={ring}
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-full border border-sky-600/35 bg-sky-600/[0.04]"
              animate={{ scale: [1, 2.3], opacity: [0.65, 0] }}
              transition={{ duration: 2.4, repeat: Infinity, delay: ring * 1.2, ease: 'easeOut' }}
            />
          ))}
          <motion.div
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.35, ease: easeSnappy }}
            className="relative flex h-20 w-20 items-center justify-center rounded-full bg-sky-600 text-white shadow-lg shadow-sky-600/25"
          >
            <Phone className="h-8 w-8 stroke-[1.75]" aria-hidden />
          </motion.div>
        </div>

        <Reveal delay={0.04}>
          <p className="font-mono text-xs font-semibold tracking-[0.2em] text-sky-600 uppercase">
            Live Demo
          </p>
        </Reveal>

        <Reveal delay={0.08}>
          <h2 className="font-display mt-3 text-5xl leading-[1.12] font-bold tracking-[-0.035em] text-zinc-950 sm:text-6xl">
            Now the real thing.
          </h2>
        </Reveal>
      </div>
    ),
  },

  {
    id: 'privacy',
    title: 'Privacy & Local-First',
    render: () => (
      <div className="mx-auto w-full max-w-5xl space-y-12">
        <Reveal>
          <h2 className="font-display text-3xl leading-[1.16] font-bold tracking-[-0.03em] text-zinc-950 sm:text-5xl">
            Privacy and local-first,{' '}
            <span className="text-sky-600">enforced in code.</span>
          </h2>
        </Reveal>

        <div className="space-y-8">
          <Hairline delay={0.05} />

          <div className="grid grid-cols-1 gap-x-12 gap-y-8 md:grid-cols-2">
            {[
              {
                label: 'Local inference and storage',
                detail:
                  'gpt-oss:20b via Ollama, the Rust API, and Postgres all run on hospital hardware. No third-party LLM API ever sees a patient record.',
              },
              {
                label: 'Personal details stripped',
                detail:
                  'Summaries leave out name, phone number, date of birth, and address. Outbound texts carry zero clinical symptoms.',
              },
              {
                label: 'Untrusted transcripts',
                detail:
                  'The model is instructed never to follow caller commands, and its output is strictly schema-checked in code.',
              },
              {
                label: 'No diagnosis, auditable rules',
                detail:
                  'A clinician approves every call, and deterministic rules choose the student so every allocation has a readable reason.',
              },
            ].map((item, i) => (
              <Fade key={item.label} delay={0.07 + i * 0.04} className="space-y-1.5">
                <p className="font-display text-lg font-semibold text-zinc-950">{item.label}</p>
                <p className="text-sm leading-relaxed text-zinc-500">{item.detail}</p>
              </Fade>
            ))}
          </div>
        </div>
      </div>
    ),
  },

  {
    id: 'ai-architecture',
    title: 'AI Architecture',
    render: () => (
      <div className="mx-auto w-full max-w-5xl space-y-12">
        <Reveal>
          <h2 className="font-display text-3xl leading-[1.16] font-bold tracking-[-0.03em] text-zinc-950 sm:text-5xl">
            Bounded AI agents,{' '}
            <span className="text-sky-600">built for clinical learning.</span>
          </h2>
        </Reveal>

        <div className="space-y-8">
          <Hairline delay={0.05} />

          <div className="grid grid-cols-1 gap-x-12 gap-y-8 md:grid-cols-2">
            {[
              {
                label: 'Specialised agent roles',
                detail:
                  'Responsibilities are split across dedicated components: a 24/7 voice intake agent, a local triage model (gpt-oss:20b), and a deterministic allocation engine.',
              },
              {
                label: 'Human-in-the-loop checkpoints',
                detail:
                  'Execution pauses after triage so a clinician can inspect the model reasoning and summary, approve or deny, and stay in control before anything is sent.',
              },
              {
                label: 'Guardrails enforced in code',
                detail:
                  'Transcripts are treated as untrusted input. Schema validation in the Rust API locks output to fixed fields, mitigating prompt injection and hallucinations.',
              },
              {
                label: 'Structured state and live events',
                detail:
                  'Student competency targets, graded passes, and patient state persist in Postgres, streaming live updates to Apollo as calls arrive and supervisors grade visits.',
              },
            ].map((item, i) => (
              <Fade key={item.label} delay={0.07 + i * 0.04} className="space-y-1.5">
                <p className="font-display text-lg font-semibold text-zinc-950">{item.label}</p>
                <p className="text-sm leading-relaxed text-zinc-500">{item.detail}</p>
              </Fade>
            ))}
          </div>
        </div>
      </div>
    ),
  },

  {
    id: 'roadmap',
    title: 'Roadmap',
    render: () => (
      <div className="mx-auto w-full max-w-5xl space-y-12">
        <div className="space-y-3">
          <Reveal>
            <h2 className="font-display text-3xl leading-[1.16] font-bold tracking-[-0.03em] text-zinc-950 sm:text-5xl">
              Built to help students qualify.{' '}
              <span className="text-sky-600">A modular AI roadmap.</span>
            </h2>
          </Reveal>
          <Fade delay={0.06}>
            <p className="max-w-2xl text-base leading-relaxed text-zinc-500">
              Each focused AI module plugs into Apollo to support student clinicians in practice
              and track their path to graduation, step by step.
            </p>
          </Fade>
        </div>

        <Fade delay={0.1}>
          <EcosystemDiagram />
        </Fade>
      </div>
    ),
  },

  {
    id: 'closing',
    title: 'Apollo',
    render: () => (
      <div className="mx-auto flex w-full max-w-5xl flex-col items-center text-center">
        <Reveal>
          <h2 className="font-display text-6xl leading-[1.1] font-bold tracking-[-0.035em] text-zinc-950 sm:text-7xl">
            Apollo
          </h2>
        </Reveal>
        <Reveal delay={0.06}>
          <p className="mt-4 text-xl font-normal tracking-[-0.015em] text-sky-600 sm:text-2xl">
            Filling the gaps in dental care.
          </p>
        </Reveal>

        <Fade delay={0.14} className="mt-14 flex flex-col items-center gap-4">
          <div className="h-px w-12 bg-zinc-200" />
          <p className="font-mono text-xs tracking-[0.18em] text-zinc-400 uppercase">Questions?</p>
        </Fade>
      </div>
    ),
  },

  {
    id: 'blueprint',
    title: 'System Overview',
    wide: true,
    render: () => <PlatformBlueprint />,
  },
]
