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
import { afterEach, describe, expect, it, vi } from 'vitest'

import { PasswordInput } from '@/components/password-input'
import {
  DEFAULT_SPRITES,
  useAuthMascot,
} from '@/features/auth/components/auth-mascot-context'
import { AuthMascotProvider } from '@/features/auth/components/auth-mascot-provider'
import {
  AuthMascotHud,
  AuthMascotStage,
} from '@/features/auth/components/auth-tavern-mascot'

function MascotFormHarness() {
  const { setFormSignal } = useAuthMascot()
  return (
    <div>
      <AuthMascotStage />
      <AuthMascotHud />
      <input
        aria-label='Username'
        onFocus={() => setFormSignal('username')}
        onBlur={() => setFormSignal('idle')}
      />
      <PasswordInput
        aria-label='Password'
        onFocus={() => setFormSignal('password')}
        onBlur={() => setFormSignal('idle')}
        onVisibilityChange={(visible) =>
          setFormSignal(visible ? 'password-peek' : 'password')
        }
      />
    </div>
  )
}

function renderMascot(mode: 'sign-in' | 'sign-up' = 'sign-in') {
  return render(
    <AuthMascotProvider mode={mode}>
      <MascotFormHarness />
    </AuthMascotProvider>
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  delete window.__RELAY_MASCOT_SPRITES__
  delete window.__RELAY_MASCOT_CONFIG__
})

describe('AuthTavernMascot Tokyo Editorial stage', () => {
  it('renders mode-specific greeting, clean collapsed dock, and default idle portrait', () => {
    const { unmount } = renderMascot('sign-in')
    expect(
      screen.getByText(
        'Welcome back! One key unlocks every model on tap tonight.'
      )
    ).toBeVisible()
    expect(screen.getByAltText('Tavern bartender mascot')).toHaveAttribute(
      'src',
      DEFAULT_SPRITES.idle
    )
    expect(screen.getByRole('button', { name: 'Try a shot' })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
    unmount()

    renderMascot('sign-up')
    expect(
      screen.getByText(
        'First round is on the house — grab a key and pull up a stool!'
      )
    ).toBeVisible()
  })

  it('cycles expressions on poke, hits 100% tipsy overload, and resets via sober up', async () => {
    const user = userEvent.setup()
    renderMascot('sign-in')

    const pokeBtn = screen.getByRole('button', {
      name: 'Poke the tavern bartender to change expression',
    })
    const img = screen.getByAltText('Tavern bartender mascot')

    await user.click(pokeBtn)
    expect(img).toHaveAttribute('src', DEFAULT_SPRITES.tipsy)

    await user.click(screen.getByRole('button', { name: 'Try a shot' }))
    expect(screen.getByText('27%')).toBeVisible()
    expect(screen.getByText('Pokes 1')).toBeVisible()

    for (let i = 0; i < 7; i++) {
      await user.click(pokeBtn)
    }
    expect(screen.getByText('100%')).toBeVisible()
    expect(img).toHaveAttribute('src', DEFAULT_SPRITES.flustered)
    expect(
      screen.getByText(
        'Whoa— room is spinning! Hit sober up before I spill the tokens!'
      )
    ).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Sober up' }))
    expect(screen.getByText('10%')).toBeVisible()
    expect(img).toHaveAttribute('src', DEFAULT_SPRITES.idle)
  })

  it('reacts to username focus, covers eyes on password focus, and peeks with dedicated default sprites', async () => {
    const user = userEvent.setup()
    renderMascot('sign-in')

    const img = screen.getByAltText('Tavern bartender mascot')
    const usernameInput = screen.getByLabelText('Username')
    const passwordInput = screen.getByLabelText('Password')

    await user.click(usernameInput)
    expect(img).toHaveAttribute('src', DEFAULT_SPRITES.greet)
    expect(
      screen.getByText(
        'Tell me your name, and I will pour your API keys right away.'
      )
    ).toBeVisible()

    await user.click(passwordInput)
    expect(img).toHaveAttribute('src', DEFAULT_SPRITES.shy)
    expect(
      screen.getByText(
        "Hands over my eyes! Type your password — I won't peek... maybe."
      )
    ).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Show password' }))
    expect(img).toHaveAttribute('src', DEFAULT_SPRITES.peek)
    expect(
      screen.getByText(
        'Hey, you clicked show password yourself — not my fault!'
      )
    ).toBeVisible()

    await user.click(
      screen.getByRole('button', {
        name: 'Poke the tavern bartender to change expression',
      })
    )
    expect(img).toHaveAttribute('src', DEFAULT_SPRITES.tipsy)
  })

  it('opens the expandable Shot Trick tray and plays clean sweep & spicy hit rounds', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const user = userEvent.setup()
    renderMascot('sign-in')

    const img = screen.getByAltText('Tavern bartender mascot')

    await user.click(screen.getByRole('button', { name: 'Try a shot' }))
    expect(screen.getByRole('button', { name: 'Pick glass 2' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Pick glass 2' }))
    expect(screen.getByText('Streak 1')).toBeVisible()
    expect(screen.getByText('Safe')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Pick glass 3' }))
    expect(screen.getByText('Streak 2')).toBeVisible()
    expect(
      screen.getByText(
        'Clean sweep! Dodged the spicy shot — cheers to sharp instincts!'
      )
    ).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'New round' }))
    expect(
      screen.getByText(
        'Glasses shuffled! Two sparkling fizzes, one fiery shot~'
      )
    ).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Pick glass 2' }))
    expect(img).toHaveAttribute('src', DEFAULT_SPRITES.flustered)
    expect(screen.queryByText(/Streak/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Spicy Shot' })).toBeDisabled()
  })

  it('applies window.__RELAY_MASCOT_CONFIG__ scale, offset, maxWidth, and dropShadow overrides', () => {
    window.__RELAY_MASCOT_SPRITES__ = {
      idle: 'https://cdn.example.com/standee-idle.png',
    }
    window.__RELAY_MASCOT_CONFIG__ = {
      scale: 1.08,
      offsetY: 12,
      maxWidth: 720,
      dropShadow: false,
    }
    const { container } = renderMascot('sign-in')
    const stage = container.querySelector('.au-ed-portrait') as HTMLElement
    const sprite = container.querySelector('.au-ed-sprite') as HTMLElement
    expect(screen.getByAltText('Tavern bartender mascot')).toHaveAttribute(
      'src',
      'https://cdn.example.com/standee-idle.png'
    )
    expect(stage.style.getPropertyValue('--mascot-scale')).toBe('1.08')
    expect(stage.style.getPropertyValue('--mascot-y')).toBe('12px')
    expect(stage.style.getPropertyValue('--mascot-max-w')).toBe('720px')
    expect(sprite).toHaveClass('no-shadow')
  })
})
