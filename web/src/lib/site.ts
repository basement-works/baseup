export const site = {
  name: "Baseup",
  maker: "Basement Works",
  version: "1.8.2",
  repo: "https://github.com/basement-works/baseup",
  download: "https://github.com/basement-works/baseup/releases/latest",
  url:
    process.env.NEXT_PUBLIC_SITE_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "http://localhost:3000"),
}

export const nav = [
  { id: "top", label: "Home" },
  { id: "how-it-works", label: "How it works" },
  { id: "features", label: "Features" },
  { id: "try", label: "Try it" },
  { id: "targets", label: "Targets" },
  { id: "faq", label: "FAQ" },
] as const
