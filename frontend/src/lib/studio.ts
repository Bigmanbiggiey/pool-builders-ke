/** Small Studio behaviours on server-rendered pages. Each is an enhancement: the page works without it. */

export function formatKes(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 12)
  return digits ? Number(digits).toLocaleString('en-KE') : ''
}

export function bindStudioHelpers(root: Document = document): void {
  // Copy buttons (lead first line, invite link).
  root.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const label = btn.querySelector('[data-copy-label]')
      try {
        await navigator.clipboard.writeText(btn.dataset.copy ?? '')
        if (label) label.textContent = 'Copied'
      } catch {
        if (label) label.textContent = 'Copy failed: press and hold to copy'
      }
    })
  })
  // Selects that save as soon as they change (photo stage); hide their fallback button.
  root.querySelectorAll<HTMLSelectElement>('select[data-autosubmit]').forEach((sel) => {
    sel.form?.querySelector<HTMLElement>('[data-hide-if-js]')?.setAttribute('hidden', '')
    sel.addEventListener('change', () => sel.form?.requestSubmit())
  })
  // Destructive forms ask first.
  root.querySelectorAll<HTMLFormElement>('form[data-confirm]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      if (!window.confirm(form.dataset.confirm ?? 'Are you sure?')) e.preventDefault()
    })
  })
  // Show/hide password: <button data-reveal="input-id" hidden>. The field goes back to hidden on
  // submit, so the browser never stores or offers it as plain text.
  root.querySelectorAll<HTMLButtonElement>('button[data-reveal]').forEach((btn) => {
    const input = root.getElementById(btn.dataset.reveal ?? '')
    if (!(input instanceof HTMLInputElement)) return
    const show = (on: boolean) => {
      input.type = on ? 'text' : 'password'
      btn.setAttribute('aria-pressed', String(on))
    }
    btn.hidden = false
    btn.addEventListener('click', () => show(input.type === 'password'))
    input.form?.addEventListener('submit', () => show(false))
  })
  // KSh inputs show thousands separators as you type.
  root.querySelectorAll<HTMLInputElement>('input[data-kes]').forEach((input) => {
    input.addEventListener('input', () => {
      input.value = formatKes(input.value)
    })
  })
}
