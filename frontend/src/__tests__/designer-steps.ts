// The designer is five steps; a test opens the one whose controls it needs, by its tab.
import { fireEvent, screen } from '@testing-library/preact'
import type { STEPS } from '../islands/PoolDesigner'

export const toStep = (name: (typeof STEPS)[number]) => fireEvent.click(screen.getByRole('button', { name }))

/** The WhatsApp link, on the Send step. */
export const sendLink = () => {
  toStep('Send')
  return screen.getByRole('link', { name: 'Send my design on WhatsApp' })
}

/** The WhatsApp message as it would be sent. */
export const sentText = () => decodeURIComponent(sendLink().getAttribute('href')!.split('text=')[1])
