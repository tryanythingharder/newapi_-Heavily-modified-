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
// Adapted for infinite-canvas, 2026-12-15.
import { createId, defaultNodeSize } from '../schema'
import type {
  CanvasPersistedEdge,
  CanvasPersistedNode,
  CanvasStylePreset,
} from '../types'
import {
  CARD_TILE_COL_GAP,
  CARD_TILE_ROW_GAP,
  getGroupWrapRect,
} from './group-geometry'

export type StylePresetSpec = {
  id: CanvasStylePreset
  labelKey: string
  promptPrefix: string
}

export const STYLE_PRESETS: StylePresetSpec[] = [
  { id: 'none', labelKey: 'No style preset', promptPrefix: '' },
  {
    id: 'cinematic',
    labelKey: 'Cinematic Realism',
    promptPrefix:
      'Cinematic film still, natural dramatic lighting, shallow depth of field, 35mm anamorphic lens, rich film color grading.',
  },
  {
    id: 'anime',
    labelKey: 'Stylized Anime',
    promptPrefix:
      'High-budget theatrical anime art style, crisp clean linework, expressive atmospheric lighting, painterly background.',
  },
  {
    id: 'cyberpunk',
    labelKey: 'Cyberpunk Neon',
    promptPrefix:
      'Cyberpunk night scene, rain-slicked reflections, volumetric neon rim lighting, high-contrast teal and magenta mood.',
  },
  {
    id: 'film',
    labelKey: 'Vintage Film',
    promptPrefix:
      'Analog Kodak Portra 35mm film photography, subtle organic grain, warm muted highlights, nostalgic mood.',
  },
  {
    id: '3d',
    labelKey: '3D CG Render',
    promptPrefix:
      'Feature-film 3D CG render, physically based shading, intricate micro-textures, soft global illumination.',
  },
]

export function getStylePresetSpec(
  preset?: CanvasStylePreset
): StylePresetSpec | undefined {
  if (!preset) return undefined
  return STYLE_PRESETS.find((item) => item.id === preset)
}

export function getStylePresetPrefix(preset?: CanvasStylePreset): string {
  if (!preset || preset === 'none') return ''
  return getStylePresetSpec(preset)?.promptPrefix ?? ''
}

export function resolveEffectiveStylePreset(
  nodeStylePreset: CanvasStylePreset | undefined,
  canvasStylePreset: CanvasStylePreset | undefined
): { preset: CanvasStylePreset; source: 'card' | 'canvas' | 'none' } {
  if (nodeStylePreset !== undefined) {
    return {
      preset: nodeStylePreset,
      source: nodeStylePreset === 'none' ? 'none' : 'card',
    }
  }
  const globalPreset = canvasStylePreset ?? 'none'
  if (globalPreset !== 'none') {
    return { preset: globalPreset, source: 'canvas' }
  }
  return { preset: 'none', source: 'none' }
}

export type StarterTemplateId =
  | 'first-last-transition'
  | 'style-quad-draw'
  | 'three-shot-ad'

export type CanvasStarterTemplateSpec = {
  id: StarterTemplateId
  labelKey: string
  descKey: string
  badgeKey: string
  groupTitleKey: string
}

export type CanvasTemplateGraphResult = {
  nodes: CanvasPersistedNode[]
  edges: CanvasPersistedEdge[]
  selectedIds: string[]
  openAgent: boolean
}

export const CANVAS_STARTER_TEMPLATES: CanvasStarterTemplateSpec[] = [
  {
    id: 'first-last-transition',
    labelKey: 'First & last frame transition',
    descKey: 'Connect start and end keyframes into a smooth transition clip',
    badgeKey: '2 frames · 1 video',
    groupTitleKey: 'Transition shot',
  },
  {
    id: 'style-quad-draw',
    labelKey: '2x2 style variations',
    descKey: 'Fan out one prompt into four style exploration cards',
    badgeKey: '1 prompt · 4 images',
    groupTitleKey: 'Style grid',
  },
  {
    id: 'three-shot-ad',
    labelKey: '3-shot ad storyboard',
    descKey: 'Draft hook, product reveal, and closing call-to-action shots',
    badgeKey: '1 brief · 3 shots',
    groupTitleKey: 'Ad storyboard',
  },
]

/**
 * Builds one of the three lightweight storyboard starter graphs. All display
 * text uses English i18n source keys passed through the optional `translate`
 * function (defaults to returning the English key verbatim).
 */
export function buildStarterTemplateGraph(
  templateId: StarterTemplateId,
  translate: (key: string) => string = (key) => key
): CanvasTemplateGraphResult {
  if (templateId === 'first-last-transition') {
    const imgSize = defaultNodeSize('image')
    const vidSize = defaultNodeSize('video')
    const groupId = createId('group')
    const firstId = createId('image')
    const lastId = createId('image')
    const vidId = createId('video')
    const frameGap = 40

    const firstNode: CanvasPersistedNode = {
      id: firstId,
      type: 'image',
      position: { x: 140, y: 140 },
      width: imgSize.width,
      height: imgSize.height,
      data: {
        kind: 'image',
        title: translate('First frame'),
        groupId,
        status: 'idle',
      },
    }
    const lastNode: CanvasPersistedNode = {
      id: lastId,
      type: 'image',
      position: { x: 140, y: 140 + imgSize.height + frameGap },
      width: imgSize.width,
      height: imgSize.height,
      data: {
        kind: 'image',
        title: translate('Last frame'),
        groupId,
        status: 'idle',
      },
    }
    const totalLeftHeight = imgSize.height * 2 + frameGap
    const vidNode: CanvasPersistedNode = {
      id: vidId,
      type: 'video',
      position: {
        x: 140 + imgSize.width + 120,
        y: 140 + Math.round((totalLeftHeight - vidSize.height) / 2),
      },
      width: vidSize.width,
      height: vidSize.height,
      data: {
        kind: 'video',
        title: translate('Transition video'),
        groupId,
        status: 'idle',
      },
    }
    const wrap = getGroupWrapRect([firstNode, lastNode, vidNode])
    const groupNode: CanvasPersistedNode = {
      id: groupId,
      type: 'group',
      position: { x: wrap.x, y: wrap.y },
      width: wrap.width,
      height: wrap.height,
      data: {
        kind: 'group',
        title: translate('Transition shot'),
        groupColor: 'sky',
      },
    }
    return {
      nodes: [groupNode, firstNode, lastNode, vidNode],
      edges: [
        {
          id: createId('edge'),
          source: firstId,
          target: vidId,
          role: 'first_frame',
        },
        {
          id: createId('edge'),
          source: lastId,
          target: vidId,
          role: 'last_frame',
        },
      ],
      selectedIds: [firstId],
      openAgent: false,
    }
  }

  if (templateId === 'style-quad-draw') {
    const noteSize = defaultNodeSize('text', 'note')
    const imgSize = defaultNodeSize('image')
    const groupId = createId('group')
    const noteId = createId('text')
    const gridX = 520
    const gridY = 120
    const gapX = CARD_TILE_COL_GAP
    const gapY = CARD_TILE_ROW_GAP
    const styleSpecs: ReadonlyArray<{
      preset: CanvasStylePreset
      titleKey: string
    }> = [
      { preset: 'cinematic', titleKey: 'Cinematic Realism' },
      { preset: 'anime', titleKey: 'Stylized Anime' },
      { preset: 'cyberpunk', titleKey: 'Cyberpunk Neon' },
      { preset: 'film', titleKey: 'Vintage Film' },
    ]

    const imageNodes: CanvasPersistedNode[] = styleSpecs.map((spec, idx) => {
      const col = idx % 2
      const row = Math.floor(idx / 2)
      return {
        id: createId('image'),
        type: 'image',
        position: {
          x: gridX + col * (imgSize.width + gapX),
          y: gridY + row * (imgSize.height + gapY),
        },
        width: imgSize.width,
        height: imgSize.height,
        data: {
          kind: 'image',
          title: translate(spec.titleKey),
          groupId,
          stylePreset: spec.preset,
          status: 'idle',
        },
      }
    })

    const wrap = getGroupWrapRect(imageNodes)
    const groupNode: CanvasPersistedNode = {
      id: groupId,
      type: 'group',
      position: { x: wrap.x, y: wrap.y },
      width: wrap.width,
      height: wrap.height,
      data: {
        kind: 'group',
        title: translate('Style grid'),
        groupColor: 'violet',
      },
    }
    const gridHeight = imgSize.height * 2 + gapY
    const noteNode: CanvasPersistedNode = {
      id: noteId,
      type: 'text',
      position: {
        x: 100,
        y: gridY + Math.round((gridHeight - noteSize.height) / 2),
      },
      width: noteSize.width,
      height: noteSize.height,
      data: {
        kind: 'text',
        textVariant: 'note',
        title: translate('Shared prompt'),
        text: '',
      },
    }

    return {
      nodes: [groupNode, noteNode, ...imageNodes],
      edges: imageNodes.map((imgNode) => ({
        id: createId('edge'),
        source: noteId,
        target: imgNode.id,
        role: 'prompt',
      })),
      selectedIds: [noteId],
      openAgent: false,
    }
  }

  // three-shot-ad
  const noteSize = defaultNodeSize('text', 'note')
  const vidSize = defaultNodeSize('video')
  const groupId = createId('group')
  const briefId = createId('text')
  const startX = 520
  const startY = 140
  const shotGap = 104
  const shotSpecs: ReadonlyArray<{ titleKey: string; promptKey: string }> = [
    {
      titleKey: 'Shot 1 · Hook',
      promptKey:
        'Opening hook shot: grab viewer attention immediately with dynamic camera motion and crisp dramatic lighting.',
    },
    {
      titleKey: 'Shot 2 · Product',
      promptKey:
        'Hero product reveal shot: smooth close-up showcase highlighting key details, materials, and clean studio lighting.',
    },
    {
      titleKey: 'Shot 3 · Closing',
      promptKey:
        'Closing call-to-action shot: balanced hero framing with gentle pull-back and clean space for brand sign-off.',
    },
  ]

  const shotNodes: CanvasPersistedNode[] = shotSpecs.map((spec, idx) => ({
    id: createId('video'),
    type: 'video',
    position: {
      x: startX + idx * (vidSize.width + shotGap),
      y: startY,
    },
    width: vidSize.width,
    height: vidSize.height,
    data: {
      kind: 'video',
      title: translate(spec.titleKey),
      groupId,
      status: 'idle',
      genParams: {
        kind: 'v',
        groupId: '',
        modelId: '',
        mode: '',
        prompt: translate(spec.promptKey),
        ratioId: '',
        resolutionId: '',
        duration: 0,
        generateAudio: true,
        count: 1,
      },
    },
  }))

  const wrap = getGroupWrapRect(shotNodes)
  const groupNode: CanvasPersistedNode = {
    id: groupId,
    type: 'group',
    position: { x: wrap.x, y: wrap.y },
    width: wrap.width,
    height: wrap.height,
    data: {
      kind: 'group',
      title: translate('Ad storyboard'),
      groupColor: 'amber',
    },
  }
  const briefNode: CanvasPersistedNode = {
    id: briefId,
    type: 'text',
    position: {
      x: 100,
      y: startY + Math.round((vidSize.height - noteSize.height) / 2),
    },
    width: noteSize.width,
    height: noteSize.height,
    data: {
      kind: 'text',
      textVariant: 'note',
      title: translate('Ad brief'),
      text: '',
    },
  }

  const edges: CanvasPersistedEdge[] = []
  const firstShot = shotNodes[0]
  const secondShot = shotNodes[1]
  const thirdShot = shotNodes[2]
  for (const shot of shotNodes) {
    edges.push({
      id: createId('edge'),
      source: briefId,
      target: shot.id,
      role: 'prompt',
    })
  }
  if (firstShot && secondShot) {
    edges.push({
      id: createId('edge'),
      source: firstShot.id,
      target: secondShot.id,
      role: 'continuation',
    })
  }
  if (secondShot && thirdShot) {
    edges.push({
      id: createId('edge'),
      source: secondShot.id,
      target: thirdShot.id,
      role: 'continuation',
    })
  }

  return {
    nodes: [groupNode, briefNode, ...shotNodes],
    edges,
    selectedIds: [briefId],
    openAgent: false,
  }
}

