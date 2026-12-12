import { ImageResponse } from "next/og"

export const size = { width: 180, height: 180 }
export const contentType = "image/png"

// Ikon layar beranda iOS: mark Baseup di ubin gelap.
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0a0a0a" }}>
        <svg width="116" height="116" viewBox="0 0 32 32" fill="none">
          <path d="M16 3.25 27.5 9.6 16 15.95 4.5 9.6Z" fill="#ff5a1f" stroke="#ff5a1f" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M4.5 15.4 16 21.75 27.5 15.4" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M4.5 21.4 16 27.75 27.5 21.4" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    ),
    size,
  )
}
