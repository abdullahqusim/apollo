import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { SLIDES } from './slides/deckData'
import { DemoRail, cn, easeSnappy } from './components/SlidePrimitives'

const FIRST_DEMO_INDEX = SLIDES.findIndex((s) => s.demoStep === 0)

const slideVariants = {
  enter: (direction: number) => ({
    x: direction > 0 ? 28 : -28,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction > 0 ? -28 : 28,
    opacity: 0,
  }),
}

export function App() {
  const [[index, direction], setPage] = useState<[number, number]>([0, 0])
  const [showOverview, setShowOverview] = useState(false)

  const currentSlide = SLIDES[index]

  const goTo = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(SLIDES.length - 1, nextIndex))
      if (clamped === index) return
      setPage([clamped, clamped > index ? 1 : -1])
      setShowOverview(false)
    },
    [index],
  )

  const next = useCallback(() => goTo(index + 1), [goTo, index])
  const prev = useCallback(() => goTo(index - 1), [goTo, index])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault()
        next()
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        prev()
      } else if (e.key === 'Home') {
        goTo(0)
      } else if (e.key === 'End') {
        goTo(SLIDES.length - 1)
      } else if (e.key.toLowerCase() === 'f') {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {})
        } else {
          document.exitFullscreen().catch(() => {})
        }
      } else if (e.key.toLowerCase() === 'o') {
        setShowOverview((v) => !v)
      } else if (e.key === 'Escape') {
        setShowOverview(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [goTo, next, prev])

  const progress = ((index + 1) / SLIDES.length) * 100

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-white text-zinc-950">
      {/* Hairline progress bar */}
      <div className="h-[2px] w-full shrink-0 bg-zinc-100">
        <motion.div
          className="h-full bg-sky-600"
          animate={{ width: `${progress}%` }}
          transition={{ duration: 0.3, ease: easeSnappy }}
        />
      </div>

      {/* Pinned DemoRail stays locked across demo slides */}
      <AnimatePresence>
        {currentSlide.demoStep !== undefined && (
          <motion.div
            key="pinned-demo-rail"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="pointer-events-auto absolute top-12 right-0 left-0 z-20 px-8 sm:px-16 lg:px-24"
          >
            <DemoRail
              active={currentSlide.demoStep}
              onSelect={(step) => goTo(FIRST_DEMO_INDEX + step)}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main slide canvas with overlapped transitions */}
      <main className="relative flex-1 overflow-hidden">
        <AnimatePresence initial={false} custom={direction}>
          <motion.div
            key={currentSlide.id}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.22, ease: easeSnappy }}
            className={cn(
              'absolute inset-0 flex items-center justify-center',
              currentSlide.wide
                ? 'px-6 py-6 pb-14 sm:px-10 lg:px-12'
                : 'px-8 py-12 sm:px-16 lg:px-24',
              currentSlide.demoStep !== undefined && 'pt-28',
            )}
          >
            {currentSlide.render()}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Quiet bottom-right controls */}
      <div className="fixed right-8 bottom-6 z-20 flex items-center gap-3 text-zinc-400">
        <button
          onClick={prev}
          disabled={index === 0}
          aria-label="Previous slide"
          className="p-1.5 transition-colors hover:text-zinc-950 disabled:opacity-25"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <button
          onClick={() => setShowOverview((v) => !v)}
          title="Slide overview (O)"
          className="font-mono text-xs tracking-wider transition-colors hover:text-zinc-950"
        >
          {String(index + 1).padStart(2, '0')} / {String(SLIDES.length).padStart(2, '0')}
        </button>

        <button
          onClick={next}
          disabled={index === SLIDES.length - 1}
          aria-label="Next slide"
          className="p-1.5 transition-colors hover:text-zinc-950 disabled:opacity-25"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Minimal overview switcher (press O) */}
      <AnimatePresence>
        {showOverview && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setShowOverview(false)}
            className="fixed inset-0 z-30 flex items-center justify-center bg-white/90 p-8 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.2, ease: easeSnappy }}
              onClick={(e) => e.stopPropagation()}
              className="grid w-full max-w-3xl grid-cols-1 gap-2 sm:grid-cols-3"
            >
              {SLIDES.map((s, i) => (
                <button
                  key={s.id}
                  onClick={() => goTo(i)}
                  className={cn(
                    'rounded-xl border px-4 py-4 text-left transition-colors',
                    i === index
                      ? 'border-sky-600 bg-sky-50/70 text-zinc-950'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400',
                  )}
                >
                  <span className="font-mono text-[11px] text-zinc-400">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <p className="mt-1 text-sm font-medium">{s.title}</p>
                </button>
              ))}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default App
