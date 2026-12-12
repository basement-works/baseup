import "server-only"
import crypto from "node:crypto"
import { cookies } from "next/headers"
import { connection } from "next/server"
import { redirect } from "next/navigation"

/*
  Login admin blog dari env:
    ADMIN_USERNAME, ADMIN_PASSWORD   kredensial admin
    ADMIN_SESSION_SECRET             kunci HMAC cookie sesi (≥ 32 karakter acak)
  Sesi = cookie httpOnly berisi { u, exp } yang ditandatangani HMAC-SHA256.
*/

const COOKIE = "baseup_admin"
const MAX_AGE = 7 * 24 * 3600 // detik

export function adminConfigured() {
  return !!(process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD && (process.env.ADMIN_SESSION_SECRET ?? "").length >= 32)
}

const secret = () => process.env.ADMIN_SESSION_SECRET ?? ""
const sign = (payload: string) => crypto.createHmac("sha256", secret()).update(payload).digest("base64url")

// Bandingkan lewat hash agar panjang berbeda pun tetap waktu-konstan.
function safeEqual(a: string, b: string) {
  const h = (s: string) => crypto.createHash("sha256").update(s).digest()
  return crypto.timingSafeEqual(h(a), h(b))
}

export function checkCredentials(username: string, password: string) {
  if (!adminConfigured()) return false
  const userOk = safeEqual(username, process.env.ADMIN_USERNAME!)
  const passOk = safeEqual(password, process.env.ADMIN_PASSWORD!)
  return userOk && passOk
}

export async function createSession(username: string) {
  const payload = Buffer.from(JSON.stringify({ u: username, exp: Math.floor(Date.now() / 1000) + MAX_AGE })).toString("base64url")
  const jar = await cookies()
  jar.set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  })
}

export async function destroySession() {
  ;(await cookies()).delete(COOKIE)
}

export async function getSession(): Promise<{ username: string } | null> {
  await connection() // sesi selalu dicek per permintaan, tidak pernah diprerender
  if (!adminConfigured()) return null
  const raw = (await cookies()).get(COOKIE)?.value
  if (!raw) return null
  const [payload, mac] = raw.split(".")
  if (!payload || !mac || !safeEqual(mac, sign(payload))) return null
  try {
    const { u, exp } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))
    if (typeof u !== "string" || typeof exp !== "number" || exp < Date.now() / 1000) return null
    return { username: u }
  } catch {
    return null
  }
}

/** Untuk halaman & action admin: arahkan ke login bila belum masuk. */
export async function requireAdmin() {
  const s = await getSession()
  if (!s) redirect("/admin/login")
  return s
}
