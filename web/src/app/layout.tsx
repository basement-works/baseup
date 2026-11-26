import type { Metadata, Viewport } from "next"
import localFont from "next/font/local"
import { Analytics } from "@vercel/analytics/next"
import { Providers, themeScript } from "@/components/providers"
import { site } from "@/lib/site"
import "./globals.css"

const sans = localFont({
  src: "../fonts/Geist-Variable.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
  display: "swap",
})
const mono = localFont({
  src: "../fonts/GeistMono-Variable.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
})

// ≤ 155 karakter: tidak terpotong di Google, WhatsApp, Slack, atau LinkedIn
const description =
  "Back it up with Baseup. Scheduled MySQL, PostgreSQL, SQLite, and folder backups for Windows, verified after every run. Free and open source."
const shareTitle = "Back it up with Baseup"

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: "Back it up with Baseup · Database & folder backups for Windows",
    template: "%s · Baseup",
  },
  description,
  applicationName: "Baseup",
  authors: [{ name: site.maker }],
  creator: site.maker,
  publisher: site.maker,
  category: "technology",
  keywords: ["database backup", "mysql backup", "postgresql backup", "sqlite backup", "windows backup", "backup verification", "sftp", "s3", "baseup"],
  alternates: { canonical: "/" },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large" } },
  openGraph: {
    type: "website",
    url: "/",
    locale: "en_US",
    siteName: "Baseup",
    title: shareTitle,
    description,
  },
  twitter: { card: "summary_large_image", title: shareTitle, description },
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e6e4de" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0e0e" },
  ],
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} dark antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh">
        <Providers>{children}</Providers>
        <Analytics />
      </body>
    </html>
  )
}
