"use client"

import * as React from "react"
import { Activity, RotateCcw } from "lucide-react"
import { motion } from "motion/react"
import { PHASE_LABEL, Pipeline, type PipelineState } from "@/components/art/pipeline"
import { DownloadButton, GhostButton } from "@/components/kit/buttons"
import { Brackets, Count, Panel, PanelHead } from "@/components/kit/panel"
import { useScrollTo } from "@/components/providers"
import { site } from "@/lib/site"

const EASE = [0.16, 1, 0.3, 1] as const

function Words({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  return (
    <span className={className}>
      {text.split(" ").map((w, i) => (
        <span key={i} className="inline-block overflow-hidden pb-[0.1em] align-bottom">
          <motion.span
            className="inline-block"
            initial={{ y: "110%" }}
            animate={{ y: 0 }}
            transition={{ duration: 1, delay: delay + i * 0.055, ease: EASE }}
          >
            {w}
            {" "}
          </motion.span>
        </span>
      ))}
    </span>
  )
}

const PHASE_INDEX = ["dump", "pack", "ship", "verify", "done"]

export function Hero() {
  const scrollTo = useScrollTo()
  const [state, setState] = React.useState<PipelineState>({ phase: "dump", run: 0 })
  const [restart, setRestart] = React.useState(0)
  const onPhase = React.useCallback((s: PipelineState) => setState(s), [])

  return (
    <section id="top" className="flex flex-col gap-(--gap)">
      <Panel className="overflow-hidden px-5 pt-10 pb-8 md:px-12 md:pt-16 md:pb-14">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5 }}
          className="label mb-12 flex flex-wrap items-center gap-x-3 gap-y-2 text-muted-foreground md:mb-20"
        >
          <span className="bg-primary px-1.5 py-0.5 text-primary-foreground">v{site.version}</span>
          <span>Desktop app for Windows</span>
          <span className="h-3 w-px bg-line" />
          <span>by {site.maker}</span>
        </motion.div>
        <h1 className="text-[clamp(2.75rem,8.6vw,8rem)] leading-[0.9] font-semibold tracking-[-0.05em]">
          <Words text="Back it up" className="block" />
          <Words text="with Baseup." className="block text-muted-foreground" delay={0.16} />
        </h1>
        <div className="mt-12 flex flex-col gap-8 md:mt-20 lg:flex-row lg:items-end lg:justify-between lg:gap-16">
          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.5, ease: EASE }}
            className="max-w-xl text-pretty text-[17px] leading-[1.6] text-muted-foreground md:text-[19px]"
          >
            Scheduled backups for your databases and folders.{" "}
            <span className="text-foreground">Every file verified, so restore day is boring.</span>
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.62, ease: EASE }}
            className="flex shrink-0 flex-wrap gap-3"
          >
            <DownloadButton />
            <GhostButton onClick={() => scrollTo("how-it-works")}>How it works</GhostButton>
          </motion.div>
        </div>
      </Panel>

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 1, delay: 0.75, ease: EASE }}
        className="flex flex-col gap-(--gap)"
      >
        <PanelHead icon={<Activity />} label="One run, live" count={`#${String(427 + state.run).padStart(4, "0")}`}>
          <span className="label hidden text-dim lg:inline">Click any source or target to toggle it</span>
        </PanelHead>
        <Panel className="relative p-3 sm:p-6 md:p-10">
          <Brackets size={12} />
          <Pipeline className="mx-auto hidden max-w-[1100px] md:block" restartKey={restart} onPhase={onPhase} />
          <Pipeline vertical className="mx-auto max-w-[420px] md:hidden" restartKey={restart} onPhase={onPhase} />
        </Panel>
        <div className="flex h-11 gap-(--gap)">
          <Panel className="flex flex-1 items-center gap-3 px-4">
            <span
              className="size-2 bg-primary"
              style={{ animation: state.phase === "done" ? undefined : "blink 1s steps(1) infinite" }}
            />
            <span className="label truncate text-foreground">{PHASE_LABEL[state.phase]}</span>
            <Count className="ml-auto hidden sm:inline">{PHASE_INDEX.indexOf(state.phase) + 1}/5</Count>
          </Panel>
          <button
            type="button"
            onClick={() => setRestart((r) => r + 1)}
            className="hairline label flex items-center gap-2 bg-panel px-4 text-muted-foreground transition-[color,background-color,transform] duration-150 ease-snap active:scale-[0.97] hover:bg-panel-2 hover:text-foreground"
          >
            <RotateCcw className="size-3.5" />
            <span className="hidden sm:inline">Run again</span>
          </button>
        </div>
      </motion.div>
    </section>
  )
}
