import React, { useEffect, useState } from 'react'
import { animate, motion, useMotionValue, useTransform } from 'framer-motion'
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const easeSnappy = [0.22, 1, 0.36, 1] as const

export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode
  delay?: number
  className?: string
}) {
  return (
    <motion.div
      initial={{ y: 14, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.34, delay, ease: easeSnappy }}
      className={className}
    >
      {children}
    </motion.div>
  )
}

export function Fade({
  children,
  delay = 0,
  y = 10,
  className,
}: {
  children: React.ReactNode
  delay?: number
  y?: number
  className?: string
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay, ease: easeSnappy }}
      className={className}
    >
      {children}
    </motion.div>
  )
}

export function Hairline({
  delay = 0,
  className,
}: {
  delay?: number
  className?: string
}) {
  return (
    <motion.div
      initial={{ scaleX: 0 }}
      animate={{ scaleX: 1 }}
      transition={{ duration: 0.4, delay, ease: easeSnappy }}
      style={{ transformOrigin: 'left' }}
      className={cn('h-px w-full bg-zinc-200', className)}
    />
  )
}

/** Streams text character-by-character like a local LLM response. */
export function Typed({
  text,
  charsPerSecond = 58,
  className,
}: {
  text: string
  charsPerSecond?: number
  className?: string
}) {
  const count = useMotionValue(0)
  const shown = useTransform(count, (current) => text.slice(0, Math.round(current)))

  useEffect(() => {
    count.set(0)
    const controls = animate(count, text.length, {
      duration: text.length / charsPerSecond,
      ease: 'linear',
    })
    return () => controls.stop()
  }, [count, text, charsPerSecond])

  return (
    <span className={className} aria-label={text}>
      <motion.span aria-hidden>{shown}</motion.span>
    </span>
  )
}

/** Advances beat count at ascending millisecond timestamps after mount. */
export function useSteps(times: readonly number[]) {
  const [step, setStep] = useState(0)
  useEffect(() => {
    setStep(0)
    const timers = times.map((ms, index) => setTimeout(() => setStep(index + 1), ms))
    return () => timers.forEach(clearTimeout)
  }, [times])
  return step
}

const DEMO_STEPS = ['01  Call', '02  Triage', '03  Match', '04  Schedule']

export function DemoRail({
  active,
  onSelect,
}: {
  active: 0 | 1 | 2 | 3
  onSelect?: (step: number) => void
}) {
  return (
    <div className="mx-auto flex w-full max-w-5xl items-center gap-8 border-b border-zinc-200 pb-3.5">
      {DEMO_STEPS.map((label, i) => {
        const isCurrent = i === active
        const isDone = i < active
        return (
          <button
            key={label}
            type="button"
            onClick={() => onSelect?.(i)}
            className="relative pb-1 text-left focus:outline-none"
          >
            <span
              className={cn(
                'font-mono text-xs tracking-wider transition-colors duration-200',
                isCurrent
                  ? 'font-semibold text-sky-600'
                  : isDone
                    ? 'text-zinc-500 hover:text-zinc-900'
                    : 'text-zinc-300 hover:text-zinc-500',
              )}
            >
              {label}
            </span>
            {isCurrent && (
              <motion.div
                layoutId="pinned-demo-rail-bar"
                transition={{ duration: 0.28, ease: easeSnappy }}
                className="absolute right-0 -bottom-[15px] left-0 h-[2px] bg-sky-600"
              />
            )}
          </button>
        )
      })}
    </div>
  )
}

export function MinimalWave({ active = true }: { active?: boolean }) {
  const heights = [24, 48, 72, 38, 86, 62, 95, 44, 78, 52, 90, 36, 68, 42, 82, 30, 56, 26]
  return (
    <div className="flex h-10 items-center gap-1.5">
      {heights.map((max, i) => (
        <motion.span
          key={i}
          className={cn(
            'w-[2.5px] rounded-full transition-colors duration-300',
            active ? 'bg-sky-600' : 'bg-zinc-200',
          )}
          animate={
            active
              ? {
                  height: [`${Math.max(16, max * 0.28)}%`, `${max}%`, `${Math.max(16, max * 0.32)}%`],
                  opacity: [0.4, 1, 0.4],
                }
              : { height: '18%', opacity: 0.6 }
          }
          transition={
            active
              ? {
                  duration: 1.3 + (i % 4) * 0.2,
                  repeat: Infinity,
                  ease: 'easeInOut',
                  delay: i * 0.05,
                }
              : { duration: 0.3 }
          }
        />
      ))}
    </div>
  )
}
