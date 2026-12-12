import { Suspense } from "react"
import { redirect } from "next/navigation"
import { NotConfigured } from "@/components/admin/chrome"
import { AdminLang } from "@/components/admin/i18n"
import { LoginForm } from "@/components/admin/login-form"
import { adminConfigured, getSession } from "@/lib/auth"
import { getAdminLang } from "@/lib/i18n/admin-server"

export const metadata = { title: "Sign in" }

export default function LoginPage() {
  return (
    <Suspense>
      <Gate />
    </Suspense>
  )
}

async function Gate() {
  const lang = await getAdminLang()
  if (adminConfigured() && (await getSession())) redirect("/admin")
  return <AdminLang lang={lang}>{adminConfigured() ? <LoginForm /> : <NotConfigured />}</AdminLang>
}
