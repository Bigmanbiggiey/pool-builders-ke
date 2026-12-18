import { useId, useRef, useState } from 'react'
import { csrfToken, formatBytes, shrinkImage } from '../lib/shrink'

export interface PhotoUploaderProps {
  uploadUrl: string
  maxSide: number
  maxMb: number
}

type ItemState = 'waiting' | 'shrinking' | 'uploading' | 'done' | 'error'
interface Item {
  id: number
  name: string
  before: number
  after?: number
  progress: number
  state: ItemState
  error?: string
}

function upload(url: string, blob: Blob, name: string, onProgress: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const form = new FormData()
    form.append('photo', blob, name)
    xhr.open('POST', url)
    xhr.setRequestHeader('X-CSRFToken', csrfToken())
    xhr.setRequestHeader('Accept', 'application/json')
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100))
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve()
      let msg = 'Upload failed. Try again.'
      try {
        const body = JSON.parse(xhr.responseText)
        msg = body.errors?.[0] ?? body.error ?? msg
      } catch { /* keep default */ }
      reject(new Error(msg))
    }
    xhr.onerror = () => reject(new Error('No connection. Check your signal and try again.'))
    xhr.send(form)
  })
}

/** Studio step 2: take or choose photos, shrink them on the phone, upload one by one. */
export function PhotoUploader({ uploadUrl, maxSide, maxMb }: PhotoUploaderProps) {
  const [items, setItems] = useState<Item[]>([])
  const [busy, setBusy] = useState(false)
  const nextId = useRef(1)
  const uid = useId()
  const patch = (id: number, p: Partial<Item>) => setItems((all) => all.map((it) => (it.id === id ? { ...it, ...p } : it)))

  async function handle(files: FileList | null) {
    if (!files?.length) return
    const batch: Item[] = [...files].map((f) => ({ id: nextId.current++, name: f.name, before: f.size, progress: 0, state: 'waiting' }))
    setItems((all) => [...all, ...batch])
    setBusy(true)
    let saved = 0
    for (const [i, file] of [...files].entries()) {
      const item = batch[i]
      if (file.size > maxMb * 1024 * 1024 * 4) {
        patch(item.id, { state: 'error', error: 'This file is too big to be a photo.' })
        continue
      }
      patch(item.id, { state: 'shrinking' })
      const blob = await shrinkImage(file, maxSide)
      const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/jpeg' ? 'jpg' : file.name.split('.').pop() || 'jpg'
      patch(item.id, { state: 'uploading', after: blob.size })
      try {
        await upload(uploadUrl, blob, `photo-${item.id}.${ext}`, (p) => patch(item.id, { progress: p }))
        patch(item.id, { state: 'done', progress: 100 })
        saved++
      } catch (e) {
        patch(item.id, { state: 'error', error: (e as Error).message })
      }
    }
    setBusy(false)
    // Show the new photos (server-rendered list with stage tags).
    if (saved) setTimeout(() => window.location.reload(), 600)
  }

  const done = items.filter((i) => i.state === 'done').length
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5">
        <label htmlFor={`${uid}-cam`} className="flex min-h-[92px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[18px] bg-navy text-[15px] font-bold text-white has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-coral">
          <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#66D4E8" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
          Take photo
          <input id={`${uid}-cam`} type="file" accept="image/*" capture="environment" className="sr-only" disabled={busy} onChange={(e) => { void handle(e.target.files); e.target.value = '' }} />
        </label>
        <label htmlFor={`${uid}-pick`} className="flex min-h-[92px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[18px] border-2 border-[#C5D6DD] bg-white text-[15px] font-bold text-navy has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-coral">
          <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#0F6FB8" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 17l-5-5-9 8" /></svg>
          From gallery
          <input id={`${uid}-pick`} type="file" accept="image/*" multiple className="sr-only" disabled={busy} onChange={(e) => { void handle(e.target.files); e.target.value = '' }} />
        </label>
      </div>
      {items.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-live="polite">
          <li className="text-sm font-semibold">{busy ? `Uploading ${Math.min(done + 1, items.length)} of ${items.length}` : `${done} of ${items.length} uploaded`}</li>
          {items.map((it) => (
            <li key={it.id} className="rounded-2xl border border-rule bg-white px-3.5 py-3">
              <div className="flex justify-between gap-2 text-sm"><span className="truncate">{it.name}</span><span className="flex-none font-mono">{it.state === 'error' ? '—' : `${it.progress}%`}</span></div>
              <div className="mt-1.5 h-2 rounded-full bg-paper"><div className={`h-2 rounded-full ${it.state === 'error' ? 'bg-coral' : 'bg-pool'}`} style={{ width: `${it.state === 'error' ? 100 : it.progress}%` }} /></div>
              <p className={`m-0 mt-1.5 text-xs ${it.state === 'error' ? 'font-semibold text-[#B43A20]' : 'text-slate'}`}>
                {it.state === 'error' ? it.error
                  : it.state === 'shrinking' ? 'Shrinking on your phone…'
                  : it.after !== undefined ? `Shrunk on your phone: ${formatBytes(it.before)} → ${formatBytes(it.after)}${it.state === 'done' ? ' · saved' : ''}`
                  : 'Waiting…'}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
