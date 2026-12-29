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
import { describe, expect, it, vi } from 'vitest'

import { FILTER_ALL } from '../constants'
import { GroupRail } from '../plaza/group-rail'
import type { PricingModel } from '../types'

function makeModel(name: string, groups: string[]): PricingModel {
  return {
    id: 0,
    model_name: name,
    quota_type: 0,
    model_ratio: 1,
    completion_ratio: 2,
    enable_groups: groups,
  }
}

describe('GroupRail', () => {
  it('renders a prominent expandable toggle when groups overflow and reveals all groups on click', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const groups = [
      'g1',
      'g2',
      'g3',
      'g4',
      'g5',
      'g6',
      '自部署',
      '不降智GPT-2',
      'g9',
    ]
    const groupRatio = Object.fromEntries(
      groups.map((g, i) => [g, 0.1 * (i + 1)])
    )
    const usableGroup = {
      ...Object.fromEntries(
        groups.map((g, i) => [g, { desc: '', ratio: 0.1 * (i + 1) }])
      ),
      自部署: {
        desc: '参考输出速度 300+ tok/s，适合实时对话和交互式编程。',
        ratio: 0.25,
      },
      '不降智GPT-2': { desc: '不降智', ratio: 0.2 },
    }
    const models = groups.map((g, i) => makeModel(`model-${i}`, [g]))

    render(
      <GroupRail
        groups={groups}
        groupRatio={groupRatio}
        usableGroup={usableGroup}
        models={models}
        value={FILTER_ALL}
        onChange={onChange}
      />
    )

    const toggle = screen.getByRole('button', { name: /Expand all groups/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveTextContent('+3')
    expect(
      screen.queryByRole('button', { name: /自部署/ })
    ).not.toBeInTheDocument()

    await user.click(toggle)

    const collapse = screen.getByRole('button', { name: /Collapse groups/i })
    expect(collapse).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: /自部署/ })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /不降智GPT-2/ })
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /自部署/ }))
    expect(onChange).toHaveBeenCalledWith('自部署')
  })
})
