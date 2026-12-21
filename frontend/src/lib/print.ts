/** "Download PDF" on a saved design's page: the browser's print dialog, where "Save as PDF" is one
 *  tap. The designer's *Save as PDF* opens the page with ?print=1, which prints once it has loaded. */

export function bindPrint(doc: Document = document, win: Pick<Window, 'print' | 'plausible'> = window): void {
  const print = () => {
    win.plausible?.('PDF')
    win.print()
  }
  doc.addEventListener('click', (e) => {
    if ((e.target as Element | null)?.closest?.('[data-print]')) print()
  })
  if (doc.querySelector('meta[name="spbk-print"]')) {
    // After the picture has loaded, or the sheet prints without it.
    if (doc.readyState === 'complete') print()
    else doc.defaultView?.addEventListener('load', print, { once: true })
  }
}
