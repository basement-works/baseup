"use client"

import * as React from "react"
import { motion, useInView } from "motion/react"
import { GithubIcon, Mark } from "@/components/brand/mark"
import { DownloadButton, GhostButton } from "@/components/kit/buttons"
import { Panel } from "@/components/kit/panel"
import { useScrollTo } from "@/components/providers"
import { nav, site } from "@/lib/site"

export function Closing() {
  const ref = React.useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { once: true, amount: 0.5 })
  const scrollTo = useScrollTo()

  return (
    <section className="flex flex-col gap-(--gap) pt-16 md:pt-28">
      <Panel className="relative overflow-hidden px-5 pt-10 pb-4 md:px-10 md:pt-16">
        <div className="flex flex-col justify-between gap-10 md:flex-row md:items-end">
          <div className="max-w-xl">
            <p className="label mb-5 text-primary">Get Baseup</p>
            <h2 className="text-balance text-[clamp(2rem,4.4vw,3.6rem)] leading-[0.98] font-semibold tracking-[-0.035em]">
              Install it tonight. Check the result in the morning.
            </h2>
            <p className="mt-5 max-w-md text-pretty text-muted-foreground">
              Installer {site.version} for 64-bit Windows. Later updates are downloaded, checked against SHA-512, and
              installed in one click.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <DownloadButton />
            <GhostButton href={site.repo} icon={<GithubIcon />}>
              Source code
            </GhostButton>
          </div>
        </div>

        {/* wordmark raksasa: logo inline di baseline yang sama, muncul dari balik masker.
            Posisi akhir selalu 0 (bilangan bulat) supaya tepi huruf tetap tajam. */}
        <div
          ref={ref}
          aria-hidden
          className="pointer-events-none mt-16 overflow-hidden pb-[0.16em] text-[21vw] leading-[0.8] md:text-[19vw] font-semibold tracking-[-0.055em] whitespace-nowrap select-none md:mt-24 lg:text-[20.5vw]"
        >
          <motion.div
            initial={{ y: "105%" }}
            animate={inView ? { y: "0%" } : undefined}
            transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
          >
            <Mark className="mr-[0.07em] inline-block h-[0.71em] w-auto align-baseline" body="var(--foreground)" />
            Baseup
          </motion.div>
        </div>
      </Panel>

      <footer className="grid gap-(--gap) md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <Panel className="flex flex-col justify-between gap-6 p-5 md:p-6">
          <p className="max-w-sm text-pretty text-[15px] text-muted-foreground">
            Baseup is made by <span className="text-foreground">{site.maker}</span> for teams that run their own
            servers and databases.
          </p>
          <span className="label text-dim">© 2026 {site.maker} · MIT</span>
        </Panel>
        <Panel className="flex flex-col gap-1 p-5 md:p-6">
          <span className="label mb-2 text-dim">Pages</span>
          {nav.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => scrollTo(n.id)}
              className="w-fit text-left text-[15px] text-muted-foreground transition-colors hover:text-primary"
            >
              {n.label}
            </button>
          ))}
        </Panel>
        <Panel className="flex flex-col gap-1 p-5 md:p-6">
          <span className="label mb-2 text-dim">Links</span>
          <a href={site.download} className="w-fit text-[15px] text-muted-foreground transition-colors hover:text-primary">
            Download installer
          </a>
          <a href={`${site.repo}/releases`} className="w-fit text-[15px] text-muted-foreground transition-colors hover:text-primary">
            Release notes
          </a>
          <a href={site.repo} className="w-fit text-[15px] text-muted-foreground transition-colors hover:text-primary">
            GitHub
          </a>
          <a href={`${site.repo}/issues`} className="w-fit text-[15px] text-muted-foreground transition-colors hover:text-primary">
            Report an issue
          </a>
        </Panel>
      </footer>
    </section>
  )
}
