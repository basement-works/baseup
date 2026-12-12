import type { Metadata, Viewport } from "next"
import { notFound } from "next/navigation"
import { RootDocument } from "@/components/root-document"
import { getDict, isLocale, locales, ogLocale } from "@/lib/i18n"
import { site } from "@/lib/site"

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }))
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  const t = getDict(lang).meta
  return {
    metadataBase: new URL(site.url),
    title: { default: t.title, template: "%s · Baseup" },
    description: t.description,
    applicationName: "Baseup",
    authors: [{ name: site.maker }],
    creator: site.maker,
    publisher: site.maker,
    category: "technology",
    keywords: ["database backup", "mysql backup", "postgresql backup", "sqlite backup", "windows backup", "backup verification", "sftp", "s3", "baseup"],
    alternates: { canonical: `/${lang}`, languages: { en: "/en", id: "/id", "x-default": "/en" } },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large" } },
    openGraph: { type: "website", url: `/${lang}`, locale: ogLocale[lang], siteName: "Baseup", title: t.share, description: t.description },
    twitter: { card: "summary_large_image", title: t.share, description: t.description },
  }
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0b" },
  ],
}

export default async function LangLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  return <RootDocument lang={lang}>{children}</RootDocument>
}
