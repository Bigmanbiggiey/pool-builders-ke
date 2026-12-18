export interface QuoteOption {
  id: string
  label: string
  /** Added to the total (before multipliers). */
  price?: number
  /** Scales the priced options, e.g. SUV = 1.25. */
  multiplier?: number
  note?: string
}

export interface QuoteGroup {
  id: string
  label: string
  /** 'one' = radio buttons, 'many' = checkboxes (add-ons). */
  pick: 'one' | 'many'
  options: QuoteOption[]
}

export type QuoteSelection = Record<string, string[]>

/** Picks the first option of every 'one' group. */
export function defaultSelection(groups: QuoteGroup[]): QuoteSelection {
  return Object.fromEntries(groups.map((g) => [g.id, g.pick === 'one' && g.options[0] ? [g.options[0].id] : []]))
}

function picked(groups: QuoteGroup[], selection: QuoteSelection) {
  return groups.flatMap((g) => g.options.filter((o) => selection[g.id]?.includes(o.id)).map((o) => ({ group: g, option: o })))
}

/** Sum of the picked prices, times every picked multiplier, rounded to a whole unit. */
export function quoteTotal(groups: QuoteGroup[], selection: QuoteSelection): number {
  const items = picked(groups, selection)
  const sum = items.reduce((n, { option }) => n + (option.price ?? 0), 0)
  const factor = items.reduce((n, { option }) => n * (option.multiplier ?? 1), 1)
  return Math.round(sum * factor)
}

export function toggleOption(groups: QuoteGroup[], selection: QuoteSelection, groupId: string, optionId: string): QuoteSelection {
  const group = groups.find((g) => g.id === groupId)
  if (!group) return selection
  const current = selection[groupId] ?? []
  const next = group.pick === 'one' ? [optionId] : current.includes(optionId) ? current.filter((id) => id !== optionId) : [...current, optionId]
  return { ...selection, [groupId]: next }
}

/** A readable summary, e.g. for a WhatsApp booking message. */
export function quoteSummary(groups: QuoteGroup[], selection: QuoteSelection, formatMoney: (n: number) => string): string {
  const lines = groups
    .map((g) => {
      const labels = g.options.filter((o) => selection[g.id]?.includes(o.id)).map((o) => o.label)
      return labels.length ? `${g.label}: ${labels.join(', ')}` : ''
    })
    .filter(Boolean)
  return [...lines, `Estimate: ${formatMoney(quoteTotal(groups, selection))}`].join('\n')
}
