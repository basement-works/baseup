import type { Metadata } from "next"
import { RootDocument } from "@/components/root-document"

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Baseup admin" },
  robots: { index: false, follow: false },
}

/** Root layout kedua: admin tidak berada di bawah /[lang]. Bahasa UI admin diatur per halaman (cookie). */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <RootDocument lang="en">
      <div className="min-h-dvh bg-subtle">{children}</div>
    </RootDocument>
  )
}
