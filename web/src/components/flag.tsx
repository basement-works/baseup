import type { Locale } from "@/lib/i18n/config"
import { cn } from "@/lib/utils"

/** Bendera kecil (SVG, karena emoji bendera tidak tampil di Windows). EN = Inggris Raya. */
export function Flag({ lang, className }: { lang: Locale; className?: string }) {
  return (
    <svg
      viewBox="0 0 30 20"
      aria-hidden
      className={cn("h-[11px] w-[16px] shrink-0 overflow-hidden rounded-[2px] shadow-[0_0_0_0.5px_rgb(0_0_0/0.18)]", className)}
    >
      {lang === "id" ? (
        <>
          <rect width="30" height="10" fill="#E70011" />
          <rect y="10" width="30" height="10" fill="#FFFFFF" />
        </>
      ) : (
        <>
          <g>
            <rect width="30" height="20" fill="#012169" />
            <path d="M0 0 30 20M30 0 0 20" stroke="#FFFFFF" strokeWidth="4" />
            <path d="M0 0 30 20M30 0 0 20" stroke="#C8102E" strokeWidth="1.6" />
            <path d="M15 0v20M0 10h30" stroke="#FFFFFF" strokeWidth="6" />
            <path d="M15 0v20M0 10h30" stroke="#C8102E" strokeWidth="3.4" />
          </g>
        </>
      )}
    </svg>
  )
}
