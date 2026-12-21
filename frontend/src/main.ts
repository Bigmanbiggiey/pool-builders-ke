import './styles/site.css'
import type { ComponentType } from 'react'
import { bindLeadLinks, rememberUtm } from './lib/leads'
import { bindCountyBand, bindProjectMorph } from './lib/moments'
import { bindPrint } from './lib/print'
import { bindStudioHelpers } from './lib/studio'

/**
 * Islands: Django renders <div data-island="Name" data-props="json-script-id"> with a
 * server-rendered fallback inside. Each island's code loads only on pages that use it.
 */
type Island = ComponentType<object>
const as = (c: unknown) => c as Island

const loaders: Record<string, () => Promise<Island>> = {
  // A shared custom shape needs its code before the first draw, or the plan would flash a rectangle.
  PoolDesigner: () =>
    Promise.all([
      import('./islands/PoolDesigner'),
      /[?&]shape=custom(&|$)/.test(window.location.search) ? import('./lib/customKit').then((k) => k.loadCustom()) : null,
    ]).then(([m]) => as(m.PoolDesigner)),
  // Studio, on a lead: the customer's 3D view.
  PoolViewer: () => import('./islands/PoolViewer').then((m) => as(m.PoolViewer)),
  BuildStages: () => import('./islands/BuildStages').then((m) => as(m.BuildStages)),
  MobileCTA: () => import('./islands/MobileCTA').then((m) => as(m.MobileCTA)),
  ProjectPlan: () => import('./islands/ProjectIslands').then((m) => as(m.ProjectPlan)),
  ProjectBeforeAfter: () => import('./islands/ProjectIslands').then((m) => as(m.ProjectBeforeAfter)),
  ProjectStages: () => import('./islands/ProjectIslands').then((m) => as(m.ProjectStages)),
  PhotoUploader: () => import('./islands/PhotoUploader').then((m) => as(m.PhotoUploader)),
}

function readProps(el: HTMLElement): unknown {
  const id = el.dataset.props
  const script = id ? document.getElementById(id) : null
  return script?.textContent ? JSON.parse(script.textContent) : {}
}

async function mountIslands() {
  // Claim each island once, before any await, so a second run can never mount it again.
  const nodes = [...document.querySelectorAll<HTMLElement>('[data-island]:not([data-claimed])')]
  nodes.forEach((el) => (el.dataset.claimed = ''))
  if (!nodes.length) return
  const [{ createElement }, { createRoot }] = await Promise.all([import('react'), import('react-dom/client')])
  nodes.forEach(async (el) => {
    const load = loaders[el.dataset.island ?? '']
    if (!load) return
    try {
      const Component = await load()
      const host = document.createElement('div')
      el.appendChild(host)
      createRoot(host).render(createElement(Component, readProps(el) as object))
      el.dataset.mounted = ''
    } catch (err) {
      // The server-rendered fallback stays visible, without the space reserved for the island.
      el.dataset.failed = ''
      console.error(`Island ${el.dataset.island} failed`, err)
    }
  })
}

/** Phone menu (a popover): close it when a link is picked, e.g. /#e-design on the home page itself. */
function bindMenu() {
  const menu = document.getElementById('site-menu')
  menu?.addEventListener('click', (event) => {
    if (!(event.target as Element).closest('a')) return
    try {
      if (menu.matches(':popover-open')) menu.hidePopover()
    } catch {
      // no popover support: the links are always shown
    }
  })
}

rememberUtm(window.location.search)
bindLeadLinks()
bindStudioHelpers()
bindMenu()
bindCountyBand()
bindProjectMorph()
bindPrint()
void mountIslands()
