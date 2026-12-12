"use client"

import { useActionState } from "react"
import { Loader2 } from "lucide-react"
import { login } from "@/app/admin/actions"
import { inputCls, labelCls } from "@/components/admin/fields"
import { useAdmin } from "@/components/admin/i18n"
import { Mark } from "@/components/brand/mark"

export function LoginForm() {
  const { t } = useAdmin()
  const [state, action, pending] = useActionState(login, null)
  return (
    <div className="grid min-h-dvh place-items-center px-5">
      <form action={action} className="w-full max-w-[360px] rounded-xl border bg-background p-7 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_12px_32px_-12px_rgb(0_0_0/0.12)]">
        <Mark className="size-8" />
        <h1 className="mt-6 text-[20px] font-semibold tracking-[-0.02em]">{t.signInTitle}</h1>
        <p className="mt-1.5 text-[14px] text-muted-foreground">{t.signInSub}</p>

        <label className="mt-7 block">
          <span className={labelCls}>{t.username}</span>
          <input name="username" autoComplete="username" required autoFocus className={inputCls} />
        </label>
        <label className="mt-4 block">
          <span className={labelCls}>{t.password}</span>
          <input name="password" type="password" autoComplete="current-password" required className={inputCls} />
        </label>

        {state?.error ? (
          <p role="alert" className="mt-4 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">
            {state.error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={pending}
          className="mt-6 inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-primary text-[14px] font-medium text-primary-foreground transition-[background-color,transform] hover:bg-primary/85 active:scale-[0.98] disabled:opacity-70"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : null}
          {t.signIn}
        </button>
      </form>
    </div>
  )
}
