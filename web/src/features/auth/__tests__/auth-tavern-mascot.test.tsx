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
import { useAuthMascot } from '@/features/auth/components/auth-mascot-context'
import { AuthMascotProvider } from '@/features/auth/components/auth-mascot-provider'
import { AuthTavernMascot } from '@/features/auth/components/auth-tavern-mascot'

function MascotFormHarness({
  mode = 'sign-in',
}: {
  mode?: 'sign-in' | 'sign-up'
}) {
  const { setFormSignal } = useAuthMascot()
  return (
    <div>
      <AuthTavernMascot mode={mode} />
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
    <AuthMascotProvider>
      <MascotFormHarness mode={mode} />
    </AuthMascotProvider>
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  delete window.__RELAY_MASCOT_SPRITES__
})

describe('AuthTavernMascot', () => {
  it('renders mode-specific greeting and default idle sticker', () => {
    const { unmount } = renderMascot('sign-in')
    expect(
      screen.getByText(
        'Welcome back! One key unlocks every model on tap tonight.'
      )
    ).toBeVisible()
    expect(screen.getByAltText('Tavern bartender mascot')).toHaveAttribute(
      'src',
      '/mascot/tavern-idle.webp'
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
    expect(screen.getByText('27%')).toBeVisible()
    expect(screen.getByText('Pokes 1')).toBeVisible()
    expect(img).toHaveAttribute('src', '/mascot/tavern-tipsy.webp')

    // 7 more pokes push tipsy from 27% to 100%
    for (let i = 0; i < 7; i++) {
      await user.click(pokeBtn)
    }
    expect(screen.getByText('100%')).toBeVisible()
    expect(img).toHaveAttribute('src', '/mascot/tavern-flustered.webp')
    expect(
      screen.getByText(
        'Whoa— room is spinning! Hit sober up before I spill the tokens!'
      )
    ).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Sober up' }))
    expect(screen.getByText('10%')).toBeVisible()
    expect(img).toHaveAttribute('src', '/mascot/tavern-idle.webp')
  })

  it('reacts to username focus, covers eyes on password focus, and peeks when password is revealed', async () => {
    const user = userEvent.setup()
    renderMascot('sign-in')

    const img = screen.getByAltText('Tavern bartender mascot')
    const usernameInput = screen.getByLabelText('Username')
    const passwordInput = screen.getByLabelText('Password')

    await user.click(usernameInput)
    expect(
      screen.getByText(
        'Tell me your name, and I will pour your API keys right away.'
      )
    ).toBeVisible()

    await user.click(passwordInput)
    expect(img).toHaveAttribute('src', '/mascot/tavern-shy.webp')
    expect(
      screen.getByText(
        "Hands over my eyes! Type your password — I won't peek... maybe."
      )
    ).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Show password' }))
    expect(img).toHaveAttribute('src', '/mascot/tavern-tipsy.webp')
    expect(
      screen.getByText(
        'Hey, you clicked show password yourself — not my fault!'
      )
    ).toBeVisible()

    // Direct poke immediately clears formSignal and reacts normally
    await user.click(
      screen.getByRole('button', {
        name: 'Poke the tavern bartender to change expression',
      })
    )
    expect(screen.getByText('Pokes 1')).toBeVisible()
    expect(
      screen.getByText(
        'Cheers! Tap a shot glass below if you dare test your luck~'
      )
    ).toBeVisible()
  })

  it('plays the 3-cup Shot Trick mini-game for both clean sweep and spicy hit', async () => {
    // First Math.random() -> spicyIndex = 0; subsequent calls for new round -> spicyIndex = 1
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const user = userEvent.setup()
    renderMascot('sign-in')

    const img = screen.getByAltText('Tavern bartender mascot')

    // Pick two safe cups (#2 and #3)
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

    // Start new round (prevSpicy=0, random=0 -> next spicyIndex=1 -> glass #2)
    await user.click(screen.getByRole('button', { name: 'New round' }))
    expect(
      screen.getByText(
        'Glasses shuffled! Two sparkling fizzes, one fiery shot~'
      )
    ).toBeVisible()

    // Hit the spicy cup (#2)
    await user.click(screen.getByRole('button', { name: 'Pick glass 2' }))
    expect(img).toHaveAttribute('src', '/mascot/tavern-flustered.webp')
    expect(screen.queryByText(/Streak/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Spicy Shot' })).toBeDisabled()
  })

  it('honors window.__RELAY_MASCOT_SPRITES__ drop-in overrides', () => {
    window.__RELAY_MASCOT_SPRITES__ = {
      idle: 'https://cdn.example.com/custom-mascot.png',
    }
    renderMascot('sign-in')
    expect(screen.getByAltText('Tavern bartender mascot')).toHaveAttribute(
      'src',
      'https://cdn.example.com/custom-mascot.png'
    )
  })
})
