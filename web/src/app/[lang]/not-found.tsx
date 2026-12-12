import Link from "next/link"
import { Mark } from "@/components/brand/mark"
import { getDict } from "@/lib/i18n"

// not-found tidak menerima params; teks dua bahasa ditampilkan berdampingan.
export default function NotFound() {
  const en = getDict("en").notFound
  const id = getDict("id").notFound
  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <div className="max-w-md text-center">
        <Mark className="mx-auto size-10" />
        <p className="mt-8 font-mono text-[12px] tracking-[0.08em] text-muted-foreground uppercase">404</p>
        <h1 className="mt-3 text-[28px] font-semibold tracking-[-0.03em]">{en.title}</h1>
        <p className="mt-2 text-[15px] text-muted-foreground">{en.body}</p>
        <p lang="id" className="mt-1 text-[14px] text-muted-foreground/80">
          {id.title}. {id.body}
        </p>
        <Link href="/" className="mt-8 inline-flex h-10 items-center rounded-md bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-colors hover:bg-primary/85">
          {en.home}
        </Link>
      </div>
    </main>
  )
}
