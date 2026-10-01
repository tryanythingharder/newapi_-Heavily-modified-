/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'

import { WebPreview, WebPreviewBody, WebPreviewConsole } from '../web-preview'

test('keeps loading content separate from native lazy loading with a sandboxed preview', () => {
  render(
    <WebPreview defaultUrl='https://preview.example'>
      <WebPreviewBody iframeLoading='lazy' loading={<p>Loading preview</p>} />
    </WebPreview>
  )
  const frame = screen.getByTitle('Preview')
  expect(frame).toHaveAttribute('loading', 'lazy')
  expect(frame).toHaveAttribute('src', 'https://preview.example')
  expect(frame.getAttribute('sandbox')).toContain('allow-scripts')
  expect(frame.getAttribute('sandbox')).not.toContain('allow-same-origin')
  expect(screen.getByText('Loading preview')).toBeVisible()
})

test('shows repeated console messages and new messages without duplicate-key errors', async () => {
  const user = userEvent.setup()
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const timestamp = new Date('2026-10-01T00:00:00Z')
  const logs = [
    { level: 'log' as const, timestamp, message: 'Store ready' },
    { level: 'log' as const, timestamp, message: 'Store ready' },
  ]
  try {
    const { rerender } = render(
      <WebPreview>
        <WebPreviewConsole logs={logs} />
      </WebPreview>
    )
    await user.click(screen.getByRole('button', { name: 'Console' }))
    expect(screen.getAllByText('Store ready', { exact: false })).toHaveLength(2)
    rerender(
      <WebPreview>
        <WebPreviewConsole
          logs={[
            { level: 'warn', timestamp, message: 'Open externally' },
            ...logs,
          ]}
        />
      </WebPreview>
    )
    expect(screen.getByText('Open externally', { exact: false })).toBeVisible()
    expect(screen.getAllByText('Store ready', { exact: false })).toHaveLength(2)
    expect(error).not.toHaveBeenCalled()
  } finally {
    error.mockRestore()
  }
})
