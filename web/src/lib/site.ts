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

