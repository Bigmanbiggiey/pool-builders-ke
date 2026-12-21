import { render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { resetSupports3D } from '../lib/pool3d/support'
import { PoolViewer } from '../islands/PoolViewer'

afterEach(() => {
  document.documentElement.classList.remove('lite')
  resetSupports3D()
})

describe('Studio 3D viewer', () => {
  it('offers the 3D view on tap where 3D can run', async () => {
    resetSupports3D()
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = (() => ({ getExtension: () => null })) as never
    render(<PoolViewer query="shape=custom&c=0,0;9,0;9,6;6,6;6,2;3,2;3,6;0,6;s7&x=steps" />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Look round it in 3D' })).toBeTruthy())
    HTMLCanvasElement.prototype.getContext = real
  })

  it('shows nothing on a lite phone: the server’s plan and side cut stand in', () => {
    document.documentElement.classList.add('lite')
    resetSupports3D()
    const { container } = render(<PoolViewer query="shape=rectangle&size=family" />)
    expect(container.innerHTML).toBe('')
  })
})
