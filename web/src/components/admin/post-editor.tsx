"use client"
/* eslint-disable @next/next/no-img-element -- pratinjau gambar unggahan */

import { startTransition, useActionState, useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import Image from "@tiptap/extension-image"
import { Placeholder } from "@tiptap/extensions"
import { Markdown } from "@tiptap/markdown"
import type { EditorView } from "@tiptap/pm/view"
import {
  ArrowLeft,
  Bold,
  Code,
  Heading2,
  Heading3,
  ImageIcon,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Minus,
  Quote,
  Redo2,
  SquareCode,
  Strikethrough,
  Trash2,
  Undo2,
  UserRound,
  X,
} from "lucide-react"
import { deletePost, savePost, uploadImage, type FormState } from "@/app/admin/actions"
import { AdminBar } from "@/components/admin/chrome"
import { useAdmin } from "@/components/admin/i18n"
import { inputCls, labelCls } from "@/components/admin/fields"
import type { Author, Post } from "@/lib/blog/posts"
import type { AdminDict } from "@/lib/i18n/admin"
import { localeNames, locales, type Locale } from "@/lib/i18n/config"
import { cn } from "@/lib/utils"

type Initial = Partial<Omit<Post, "author">> & { author: Author }

const MAX_BYTES = 5 * 1024 * 1024
const today = () => new Date().toISOString().slice(0, 10)
const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)

async function upload(file: File, t: AdminDict): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error(t.errNotImage)
  if (file.size > MAX_BYTES) throw new Error(t.errTooBig)
  const fd = new FormData()
  fd.set("file", file)
  const r = await uploadImage(fd)
  if (!r.url) throw new Error(r.error ?? t.errUpload)
  return r.url
}

const imageFiles = (dt: DataTransfer | null) => Array.from(dt?.files ?? []).filter((f) => f.type.startsWith("image/"))

export function PostEditor({ initial, justSaved = false }: { initial: Initial; justSaved?: boolean }) {
  const { lang: uiLang, t } = useAdmin()
  const isNew = !initial.slug
  const [postLang, setPostLang] = useState<Locale>(initial.lang ?? uiLang)
  const [title, setTitle] = useState(initial.title ?? "")
  const [slug, setSlug] = useState(initial.slug ?? "")
  const [slugTouched, setSlugTouched] = useState(!isNew)
  const [excerpt, setExcerpt] = useState(initial.excerpt ?? "")
  const [date, setDate] = useState(initial.date ?? today())
  const [banner, setBanner] = useState(initial.banner ?? "")
  const [author, setAuthor] = useState<Author>(initial.author)
  const [draft, setDraft] = useState(initial.draft ?? false)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(0) // unggahan yang sedang berjalan
  const [uploadError, setUploadError] = useState("")
  const formRef = useRef<HTMLFormElement>(null)

  const [state, formAction, pending] = useActionState(async (prev: FormState, fd: FormData) => {
    const r = await savePost(prev, fd)
    if (r?.ok) setDirty(false)
    return r
  }, justSaved ? { ok: true, message: t.saved } : null)

  const touch = () => setDirty(true)

  const withUpload = useCallback(async (file: File, then: (url: string) => void) => {
    setUploadError("")
    setBusy((n) => n + 1)
    try {
      then(await upload(file, t))
      setDirty(true)
    } catch (e) {
      setUploadError((e as Error).message)
    } finally {
      setBusy((n) => n - 1)
    }
  }, [t])

  // gambar yang ditempel / dijatuhkan ke editor
  const insertImages = useCallback(
    (view: EditorView, files: File[], pos?: number) => {
      for (const f of files)
        void withUpload(f, (src) => {
          const node = view.state.schema.nodes.image.create({ src, alt: "" })
          const at = pos ?? view.state.selection.to
          view.dispatch(view.state.tr.insert(Math.min(at, view.state.doc.content.size), node))
        })
    },
    [withUpload],
  )

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        underline: false, // tidak ada padanannya di Markdown
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      Image,
      Placeholder.configure({ placeholder: t.bodyPh }),
      Markdown,
    ],
    content: initial.content ?? "",
    contentType: "markdown",
    editorProps: {
      attributes: { class: "prose-blog", "aria-label": t.bodyLabel },
      handlePaste: (view, event) => {
        const files = imageFiles(event.clipboardData)
        if (!files.length) return false
        insertImages(view, files)
        return true
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = moved ? [] : imageFiles(event.dataTransfer)
        if (!files.length) return false
        event.preventDefault()
        insertImages(view, files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos)
        return true
      },
    },
    onUpdate: touch,
  })

  const submit = useCallback(() => {
    const form = formRef.current
    if (!form || !editor) return
    if (!form.reportValidity()) return
    const fd = new FormData(form)
    fd.set("content", editor.getMarkdown())
    startTransition(() => formAction(fd))
  }, [editor, formAction])

  // Ctrl/Cmd+S menyimpan; peringatan bila menutup halaman dengan perubahan belum tersimpan
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault()
        submit()
      }
    }
    const onLeave = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault()
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener("beforeunload", onLeave)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("beforeunload", onLeave)
    }
  }, [submit, dirty])


  const primaryLabel = draft ? t.saveDraft : isNew || initial.draft ? t.publish : t.update
  const status = pending ? t.saving : busy ? t.uploading : dirty ? t.unsaved : state?.ok ? state.message : isNew ? t.newStatus : t.allSaved

  return (
    <>
      <AdminBar>
        <span className={cn("mr-2 hidden truncate text-[13px] lg:inline", dirty ? "text-foreground/80" : "text-muted-foreground")} aria-live="polite">
          {dirty ? <span className="mr-1.5 inline-block size-1.5 rounded-full bg-brand align-middle" /> : null}
          {status}
        </span>
        <button
          type="button"
          onClick={submit}
          disabled={pending || busy > 0}
          className="mr-1 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-primary px-3 text-[13px] font-medium text-primary-foreground transition-[background-color,transform] hover:bg-primary/85 active:scale-[0.98] disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-3.5 animate-spin" /> : null}
          {primaryLabel}
        </button>
      </AdminBar>

      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        className="mx-auto grid max-w-[1240px] gap-6 px-4 py-6 sm:px-5 sm:py-8 lg:grid-cols-[1fr_300px]"
      >
        <input type="hidden" name="original" value={initial.slug ?? ""} />
        <input type="hidden" name="banner" value={banner} />
        <input type="hidden" name="authorAvatar" value={author.avatar ?? ""} />

        {/* ── Kanvas tulis: tampil seperti artikelnya ── */}
        <div className="min-w-0">
          <Link href="/admin" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeft className="size-3.5" /> {t.back}
          </Link>

          {state?.error || uploadError ? (
            <p role="alert" className="mb-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-[13.5px] text-destructive">
              <span className="flex-1">{state?.error || uploadError}</span>
              {uploadError ? (
                <button type="button" onClick={() => setUploadError("")} aria-label={t.dismiss}>
                  <X className="size-4" />
                </button>
              ) : null}
            </p>
          ) : null}

          <div className="overflow-hidden rounded-xl border bg-background">
            <BannerField t={t} banner={banner} onPick={(f) => withUpload(f, setBanner)} onRemove={() => (setBanner(""), touch())} />

            <div className="mx-auto max-w-3xl px-5 pt-8 sm:px-6 sm:pt-10 md:px-10">
              <textarea
                name="title"
                required
                rows={1}
                value={title}
                placeholder={t.titlePh}
                onChange={(e) => {
                  setTitle(e.target.value)
                  if (!slugTouched) setSlug(slugify(e.target.value))
                  touch()
                }}
                className="field-sizing-content w-full resize-none overflow-hidden bg-transparent text-[clamp(1.9rem,4vw,2.7rem)] leading-[1.1] font-semibold tracking-[-0.04em] outline-none placeholder:text-muted-foreground/45"
              />
              <textarea
                name="excerpt"
                rows={1}
                value={excerpt}
                maxLength={300}
                placeholder={t.excerptPh}
                onChange={(e) => (setExcerpt(e.target.value), touch())}
                className="field-sizing-content mt-3 w-full resize-none overflow-hidden bg-transparent text-[17px] leading-[1.55] text-muted-foreground outline-none sm:text-[18px] placeholder:text-muted-foreground/45"
              />
            </div>

            <Toolbar t={t} editor={editor} onImage={(f) => editor && insertImages(editor.view, [f])} />

            <div className="mx-auto max-w-3xl px-5 pt-8 pb-16 sm:px-6 md:px-10">
              <EditorContent editor={editor} />
            </div>
          </div>
          <p className="mt-3 text-right font-mono text-[11.5px] text-muted-foreground">
            {editor ? <WordCount editor={editor} t={t} /> : null}
            <span className="hidden sm:inline">{t.saveHint}</span>
          </p>
        </div>

        {/* ── Pengaturan ── */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start lg:pt-9">
          <Panel title={t.publishing}>
            <label className="flex cursor-pointer items-center justify-between gap-3 text-[13.5px]">
              <span>
                <span className="block font-medium">{t.draft}</span>
                <span className="text-[12.5px] text-muted-foreground">{t.draftHint}</span>
              </span>
              <input
                type="checkbox"
                name="draft"
                checked={draft}
                onChange={(e) => (setDraft(e.target.checked), touch())}
                className="peer sr-only"
              />
              <span className="relative h-5 w-9 shrink-0 rounded-full bg-input transition-colors peer-checked:bg-foreground peer-focus-visible:ring-3 peer-focus-visible:ring-foreground/15 after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-background after:shadow-sm after:transition-transform peer-checked:after:translate-x-4" />
            </label>
            <label className="block">
              <span className={labelCls}>{t.publishDate}</span>
              <input type="date" name="date" required value={date} onChange={(e) => (setDate(e.target.value), touch())} className={inputCls} />
            </label>
            <div>
              <span className={labelCls}>{t.articleLang}</span>
              <div role="radiogroup" aria-label={t.articleLang} className="grid grid-cols-2 gap-1 rounded-md border p-0.5">
                <input type="hidden" name="lang" value={postLang} />
                {locales.map((l) => (
                  <button
                    key={l}
                    type="button"
                    role="radio"
                    aria-checked={postLang === l}
                    onClick={() => (setPostLang(l), touch())}
                    className={cn(
                      "h-8 truncate rounded-[5px] px-2 text-[12.5px] font-medium transition-colors",
                      postLang === l ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {localeNames[l]}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className={labelCls}>{t.url}</span>
              <div className="flex items-center rounded-md border border-input bg-background focus-within:border-foreground/40 focus-within:ring-3 focus-within:ring-foreground/8">
                <span className="pl-3 font-mono text-[12.5px] text-muted-foreground">/{postLang}/blog/</span>
                <input
                  name="slug"
                  required
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  title={t.slugTitle}
                  value={slug}
                  onChange={(e) => {
                    setSlug(slugify(e.target.value) + (e.target.value.endsWith("-") ? "-" : ""))
                    setSlugTouched(true)
                    touch()
                  }}
                  className="h-9 min-w-0 flex-1 bg-transparent pr-3 font-mono text-[12.5px] outline-none"
                />
              </div>
            </label>
          </Panel>

          <Panel title={t.author}>
            <div className="flex items-center gap-3">
              <ImagePick
                label={t.authorPhoto}
                onPick={(f) => withUpload(f, (url) => setAuthor((a) => ({ ...a, avatar: url })))}
                className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-full border bg-subtle text-muted-foreground transition-colors hover:border-foreground/30"
              >
                {author.avatar ? <img src={author.avatar} alt="" className="absolute inset-0 size-full object-cover" /> : <UserRound className="size-6" />}
              </ImagePick>
              <div className="min-w-0 text-[12.5px] leading-snug text-muted-foreground">
                {t.photoHint}
                {author.avatar ? (
                  <button type="button" className="mt-1 block text-foreground/80 underline underline-offset-2 hover:text-foreground" onClick={() => (setAuthor((a) => ({ ...a, avatar: undefined })), touch())}>
                    {t.removePhoto}
                  </button>
                ) : null}
              </div>
            </div>
            <label className="block">
              <span className={labelCls}>{t.name}</span>
              <input name="authorName" required value={author.name} onChange={(e) => (setAuthor((a) => ({ ...a, name: e.target.value })), touch())} className={inputCls} />
            </label>
            <label className="block">
              <span className={labelCls}>
                {t.role} <span className="font-normal text-muted-foreground">{t.optional}</span>
              </span>
              <input name="authorRole" value={author.role ?? ""} placeholder={t.rolePh} onChange={(e) => (setAuthor((a) => ({ ...a, role: e.target.value })), touch())} className={inputCls} />
            </label>
          </Panel>

          {!isNew ? (
            <div className="flex items-center justify-between px-1 text-[13px]">
              <Link href={`/${initial.lang ?? "en"}/blog/${initial.slug}`} target="_blank" className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                {t.viewLive}
              </Link>
              <DeleteButton slug={initial.slug!} t={t} />
            </div>
          ) : null}
        </aside>
      </form>
    </>
  )
}

/* ── Bagian-bagian kecil ─────────────────────────────────────────── */

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-background">
      <h2 className="border-b px-4 py-2.5 font-mono text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase">{title}</h2>
      <div className="flex flex-col gap-4 p-4">{children}</div>
    </section>
  )
}

function ImagePick({ onPick, label, className, children }: { onPick: (f: File) => void; label: string; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" aria-label={label} title={label} onClick={() => ref.current?.click()} className={className}>
        {children}
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onPick(f)
          e.target.value = ""
        }}
      />
    </>
  )
}

function BannerField({ t, banner, onPick, onRemove }: { t: AdminDict; banner: string; onPick: (f: File) => void; onRemove: () => void }) {
  const [over, setOver] = useState(false)
  const drop = {
    onDragOver: (e: React.DragEvent) => {
      if (Array.from(e.dataTransfer.types).includes("Files")) {
        e.preventDefault()
        setOver(true)
      }
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: React.DragEvent) => {
      setOver(false)
      const f = imageFiles(e.dataTransfer)[0]
      if (f) {
        e.preventDefault()
        onPick(f)
      }
    },
  }

  if (banner)
    return (
      <div className="group relative aspect-[21/9] border-b bg-subtle" {...drop}>
        <img src={banner} alt="" className="absolute inset-0 size-full object-cover" />
        <div className="absolute top-3 right-3 flex gap-1.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
          <ImagePick onPick={onPick} label={t.replaceBanner} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-background/90 px-2.5 text-[12.5px] font-medium shadow-sm backdrop-blur hover:bg-background">
            <ImagePlus className="size-3.5" /> {t.replace}
          </ImagePick>
          <button type="button" onClick={onRemove} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-background/90 px-2.5 text-[12.5px] font-medium shadow-sm backdrop-blur hover:bg-background">
            <Trash2 className="size-3.5" /> {t.remove}
          </button>
        </div>
      </div>
    )

  return (
    <div {...drop}>
      <ImagePick
        onPick={onPick}
        label={t.addBanner}
        className={cn(
          "flex w-full flex-col items-center justify-center gap-1.5 border-b border-dashed py-10 text-muted-foreground transition-colors hover:bg-subtle hover:text-foreground",
          over && "bg-subtle text-foreground",
        )}
      >
        <ImageIcon className="size-5" />
        <span className="text-[13.5px] font-medium">{t.addBanner}</span>
        <span className="px-4 text-center text-[12px]">{t.bannerHint}</span>
      </ImagePick>
    </div>
  )
}

function WordCount({ editor, t }: { editor: Editor; t: AdminDict }) {
  const words = useEditorState({ editor, selector: ({ editor: e }) => e.getText().split(/\s+/).filter(Boolean).length })
  return (
    <>
      {t.words(words)}
      <span className="hidden sm:inline"> · </span>
    </>
  )
}

function Toolbar({ t, editor, onImage }: { t: AdminDict; editor: Editor | null; onImage: (f: File) => void }) {
  // hook status dipasang ulang begitu editor siap
  if (!editor) return <div className="h-[45px] border-y" />
  return <ToolbarInner t={t} editor={editor} onImage={onImage} />
}

function ToolbarInner({ t, editor, onImage }: { t: AdminDict; editor: Editor; onImage: (f: File) => void }) {
  const [linkOpen, setLinkOpen] = useState(false)
  const [href, setHref] = useState("")

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            strike: e.isActive("strike"),
            code: e.isActive("code"),
            h2: e.isActive("heading", { level: 2 }),
            h3: e.isActive("heading", { level: 3 }),
            ul: e.isActive("bulletList"),
            ol: e.isActive("orderedList"),
            quote: e.isActive("blockquote"),
            codeBlock: e.isActive("codeBlock"),
            link: e.isActive("link"),
            undo: e.can().undo(),
            redo: e.can().redo(),
          }),
  })

  const c = () => editor.chain().focus()
  const openLink = () => {
    setHref(editor.getAttributes("link").href ?? "")
    setLinkOpen(true)
  }
  const applyLink = () => {
    const url = href.trim()
    if (!url) c().extendMarkRange("link").unsetLink().run()
    else c().extendMarkRange("link").setLink({ href: /^(https?:|mailto:|\/|#)/.test(url) ? url : `https://${url}` }).run()
    setLinkOpen(false)
  }

  return (
    <div className="sticky top-14 z-30 border-y bg-background">
      <div className="flex items-center gap-0.5 overflow-x-auto px-2 py-1.5 [scrollbar-width:none] sm:flex-wrap sm:px-3" role="toolbar" aria-label={t.formatting}>
        <Btn label={t.heading} active={s.h2} onClick={() => c().toggleHeading({ level: 2 }).run()}>
          <Heading2 />
        </Btn>
        <Btn label={t.subheading} active={s.h3} onClick={() => c().toggleHeading({ level: 3 }).run()}>
          <Heading3 />
        </Btn>
        <Sep />
        <Btn label={t.bold} active={s.bold} onClick={() => c().toggleBold().run()}>
          <Bold />
        </Btn>
        <Btn label={t.italic} active={s.italic} onClick={() => c().toggleItalic().run()}>
          <Italic />
        </Btn>
        <Btn label={t.strike} active={s.strike} onClick={() => c().toggleStrike().run()}>
          <Strikethrough />
        </Btn>
        <Btn label={t.code} active={s.code} onClick={() => c().toggleCode().run()}>
          <Code />
        </Btn>
        <Btn label={t.link} active={s.link || linkOpen} onClick={openLink}>
          <Link2 />
        </Btn>
        <Sep />
        <Btn label={t.bullets} active={s.ul} onClick={() => c().toggleBulletList().run()}>
          <List />
        </Btn>
        <Btn label={t.numbers} active={s.ol} onClick={() => c().toggleOrderedList().run()}>
          <ListOrdered />
        </Btn>
        <Btn label={t.quote} active={s.quote} onClick={() => c().toggleBlockquote().run()}>
          <Quote />
        </Btn>
        <Btn label={t.codeBlock} active={s.codeBlock} onClick={() => c().toggleCodeBlock().run()}>
          <SquareCode />
        </Btn>
        <Btn label={t.divider} onClick={() => c().setHorizontalRule().run()}>
          <Minus />
        </Btn>
        <ImagePick onPick={onImage} label={t.image} className={btnCls(false)}>
          <ImagePlus />
        </ImagePick>
        <div className="ml-auto flex">
          <Btn label={t.undo} disabled={!s.undo} onClick={() => c().undo().run()}>
            <Undo2 />
          </Btn>
          <Btn label={t.redo} disabled={!s.redo} onClick={() => c().redo().run()}>
            <Redo2 />
          </Btn>
        </div>
      </div>

      {linkOpen ? (
        <div className="flex items-center gap-2 border-t px-3 py-2">
          <Link2 className="size-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={href}
            onChange={(e) => setHref(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                applyLink()
              } else if (e.key === "Escape") {
                setLinkOpen(false)
                editor.commands.focus()
              }
            }}
            placeholder={t.linkPh}
            className="h-8 min-w-0 flex-1 bg-transparent text-[13.5px] outline-none"
          />
          <button type="button" onClick={applyLink} className="h-7 rounded-md bg-primary px-2.5 text-[12.5px] font-medium text-primary-foreground">
            {t.apply}
          </button>
          <button type="button" onClick={() => setLinkOpen(false)} aria-label={t.cancel} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent">
            <X className="size-4" />
          </button>
        </div>
      ) : null}
      <LinkShortcut editor={editor} onOpen={openLink} />
    </div>
  )
}

/** Ctrl/Cmd+K membuka kolom tautan saat fokus di editor. */
function LinkShortcut({ editor, onOpen }: { editor: Editor; onOpen: () => void }) {
  const open = useRef(onOpen)
  useEffect(() => {
    open.current = onOpen
  })
  useEffect(() => {
    const dom = editor.view.dom
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        open.current()
      }
    }
    dom.addEventListener("keydown", onKey)
    return () => dom.removeEventListener("keydown", onKey)
  }, [editor])
  return null
}

const btnCls = (active: boolean) =>
  cn(
    "grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-[17px]",
    active && "bg-accent text-foreground",
  )

function Btn({ label, active = false, disabled, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={active} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick} className={btnCls(active)}>
      {children}
    </button>
  )
}

const Sep = () => <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />

function DeleteButton({ slug, t }: { slug: string; t: AdminDict }) {
  const [pending, setPending] = useState(false)
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!confirm(t.confirmDelete)) return
        const fd = new FormData()
        fd.set("slug", slug)
        setPending(true)
        startTransition(() => deletePost(fd))
      }}
      className="inline-flex items-center gap-1.5 text-destructive/90 hover:text-destructive disabled:opacity-60"
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />} {t.delete}
    </button>
  )
}
