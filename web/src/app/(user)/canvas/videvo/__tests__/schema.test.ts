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
// @ts-ignore Bun supplies its test API at runtime.
import { describe, expect, it } from 'bun:test'

import { classifyCanvasFailureReason } from '../lib/failure-reason'
import { hasAnyVisibleNodeInViewport } from '../lib/node-layout'
import {
  buildProjectCardSummary,
  collectReferencedStorageKeys,
} from '../lib/project-summary'
import {
  createEmptyCanvasDocument,
  migrateCanvasDocument,
  parseDocumentBackup,
  sanitizeAndValidateDocument,
  serializeDocumentBackup,
} from '../schema'
import {
  MAX_NODE_RESULT_HISTORY,
  type CanvasDocumentV1,
  type CanvasNodeResultHistoryEntry,
} from '../types'

describe('canvas document schema v1', () => {
  it('creates and validates an empty v1 document', () => {
    const doc = createEmptyCanvasDocument('Episode 01')

    const parsed = migrateCanvasDocument(doc)

    expect(parsed.schemaVersion).toBe(1)
    expect(parsed.title).toBe('Episode 01')
    expect(parsed.nodes).toEqual([])
    expect(parsed.edges).toEqual([])
  })

  it('rejects inline data: base64 URLs in task-artifact and external-url refs', () => {
    const base = createEmptyCanvasDocument('No Base64')
    const withDataCached: CanvasDocumentV1 = {
      ...base,
      nodes: [
        {
          id: 'img_1',
          type: 'image',
          position: { x: 0, y: 0 },
          width: 300,
          height: 300,
          data: {
            kind: 'image',
            title: 'Inline',
            media: {
              source: 'task-artifact',
              taskId: 'task_1',
              artifactKey: 'image_0',
              cachedUrl: 'data:image/png;base64,iVBORw0KGgo=',
            },
          },
        },
      ],
    }

    expect(() => sanitizeAndValidateDocument(withDataCached)).toThrow(
      'CANVAS_INLINE_MEDIA_FORBIDDEN'
    )

    const withBlobExternal: CanvasDocumentV1 = {
      ...base,
      nodes: [
        {
          id: 'img_2',
          type: 'image',
          position: { x: 0, y: 0 },
          width: 300,
          height: 300,
          data: {
            kind: 'image',
            title: 'Blob',
            media: {
              source: 'external-url',
              url: 'blob:https://videvo.live/1234',
            },
          },
        },
      ],
    }

    expect(() => sanitizeAndValidateDocument(withBlobExternal)).toThrow(
      'CANVAS_INLINE_MEDIA_FORBIDDEN'
    )
  })

  it('strips dangling edges, edges targeting groups, duplicates, and invalid groupId', () => {
    const base = createEmptyCanvasDocument('Cleanup')
    const dirty: CanvasDocumentV1 = {
      ...base,
      nodes: [
        {
          id: 'grp_1',
          type: 'group',
          position: { x: 0, y: 0 },
          width: 600,
          height: 400,
          data: { kind: 'group', title: 'Scene 1' },
        },
        {
          id: 'img_1',
          type: 'image',
          position: { x: 20, y: 60 },
          width: 300,
          height: 300,
          data: { kind: 'image', title: 'A', groupId: 'missing_group' },
        },
        {
          id: 'vid_1',
          type: 'video',
          position: { x: 400, y: 60 },
          width: 384,
          height: 216,
          data: { kind: 'video', title: 'B', groupId: 'grp_1' },
        },
      ],
      edges: [
        {
          id: 'e_valid',
          source: 'img_1',
          target: 'vid_1',
          role: 'first_frame',
        },
        { id: 'e_dup', source: 'img_1', target: 'vid_1', role: 'first_frame' },
        { id: 'e_self', source: 'img_1', target: 'img_1', role: 'reference' },
        {
          id: 'e_dangling',
          source: 'img_1',
          target: 'ghost',
          role: 'reference',
        },
        {
          id: 'e_to_group',
          source: 'img_1',
          target: 'grp_1',
          role: 'reference',
        },
      ],
    }

    const clean = sanitizeAndValidateDocument(dirty)

    expect(
      clean.nodes.find((n) => n.id === 'img_1')?.data.groupId
    ).toBeUndefined()
    expect(clean.nodes.find((n) => n.id === 'vid_1')?.data.groupId).toBe(
      'grp_1'
    )
    expect(clean.edges).toEqual([
      { id: 'e_valid', source: 'img_1', target: 'vid_1', role: 'first_frame' },
    ])
  })

  it('rejects unsupported schema versions', () => {
    expect(() =>
      migrateCanvasDocument({ schemaVersion: 99, id: 'p1', title: 'Future' })
    ).toThrow('CANVAS_SCHEMA_UNSUPPORTED:99')
  })

  it('round-trips JSON backups with a fresh project ID and rejects inline base64 payloads', () => {
    const doc = createEmptyCanvasDocument('Backup Scene')
    doc.stylePreset = 'anime'
    doc.nodes.push({
      id: 'txt_1',
      type: 'text',
      position: { x: 100, y: 100 },
      width: 340,
      height: 224,
      data: {
        kind: 'text',
        textVariant: 'script',
        title: 'Chapter 1',
        text: 'Rain falls over the station.',
      },
    })

    const raw = serializeDocumentBackup(doc)
    const restored = parseDocumentBackup(raw)
    expect(restored.id).not.toBe(doc.id)
    expect(restored.title).toBe('Backup Scene')
    expect(restored.stylePreset).toBe('anime')
    expect(restored.nodes[0]?.data.textVariant).toBe('script')

    const tampered = raw.replace(
      '"nodes": [',
      '"nodes": [{"id":"bad","type":"image","position":{"x":0,"y":0},"width":300,"height":300,"data":{"kind":"image","title":"Bad","media":{"source":"external-url","url":"data:image/png;base64,AA=="}}},'
    )
    expect(() => parseDocumentBackup(tampered)).toThrow()
  })

  it('round-trips audio asset nodes with audioDuration and strips edges targeting audio', () => {
    const base = createEmptyCanvasDocument('Audio Refs')
    const doc: CanvasDocumentV1 = {
      ...base,
      nodes: [
        {
          id: 'aud_1',
          type: 'audio',
          position: { x: 40, y: 80 },
          width: 332,
          height: 118,
          data: {
            kind: 'audio',
            title: 'Rain BGM',
            status: 'succeeded',
            audioDuration: 18.5,
            media: {
              source: 'local-blob',
              blobId: 'blob_audio_1',
              name: 'rain.mp3',
              mimeType: 'audio/mpeg',
              bytes: 294_912,
            },
          },
        },
        {
          id: 'vid_1',
          type: 'video',
          position: { x: 460, y: 80 },
          width: 533,
          height: 300,
          data: { kind: 'video', title: 'Shot 1' },
        },
      ],
      edges: [
        { id: 'e_out', source: 'aud_1', target: 'vid_1', role: 'reference' },
        { id: 'e_in', source: 'vid_1', target: 'aud_1', role: 'reference' },
      ],
    }

    const clean = sanitizeAndValidateDocument(doc)
    expect(clean.nodes[0]?.data.audioDuration).toBe(18.5)
    expect(clean.edges).toEqual([
      { id: 'e_out', source: 'aud_1', target: 'vid_1', role: 'reference' },
    ])

    const inlineAudio: CanvasDocumentV1 = {
      ...base,
      nodes: [
        {
          id: 'aud_bad',
          type: 'audio',
          position: { x: 0, y: 0 },
          width: 332,
          height: 118,
          data: {
            kind: 'audio',
            title: 'Bad inline audio',
            media: {
              source: 'external-url',
              url: 'data:audio/mpeg;base64,SUQz',
            },
          },
        },
      ],
    }
    expect(() => sanitizeAndValidateDocument(inlineAudio)).toThrow(
      'CANVAS_INLINE_MEDIA_FORBIDDEN'
    )
  })

  it('builds project card summary with multi-cover items, normalized mini-map, counts, and snippet', () => {
    const doc = createEmptyCanvasDocument('Storyboard A')
    doc.nodes.push(
      {
        id: 'txt_1',
        type: 'text',
        position: { x: 0, y: 0 },
        width: 320,
        height: 180,
        data: {
          kind: 'text',
          title: 'Script',
          text: 'Opening aerial shot sweeping across a neon harbor at dusk.',
        },
      },
      {
        id: 'img_1',
        type: 'image',
        position: { x: 420, y: 0 },
        width: 300,
        height: 300,
        data: {
          kind: 'image',
          title: 'Frame 1',
          media: {
            source: 'local-blob',
            blobId: 'blob_cover_1',
            name: 'f1.png',
            mimeType: 'image/png',
            bytes: 10,
          },
        },
      },
      {
        id: 'vid_1',
        type: 'video',
        position: { x: 820, y: 0 },
        width: 533,
        height: 300,
        data: {
          kind: 'video',
          title: 'Shot 1',
          thumbnailKey: 'thumb_shot_1',
        },
      },
      {
        id: 'aud_1',
        type: 'audio',
        position: { x: 420, y: 360 },
        width: 332,
        height: 118,
        data: { kind: 'audio', title: 'BGM' },
      }
    )
    doc.edges.push({
      id: 'e1',
      source: 'txt_1',
      target: 'img_1',
      role: 'prompt',
    })

    const summary = buildProjectCardSummary(doc)
    expect(summary.nodeCount).toBe(4)
    expect(summary.textCount).toBe(1)
    expect(summary.imageCount).toBe(1)
    expect(summary.videoCount).toBe(1)
    expect(summary.audioCount).toBe(1)
    expect(summary.edgeCount).toBe(1)
    expect(summary.coverItems).toHaveLength(2)
    expect(summary.coverBlobId).toBe('blob_cover_1')
    expect(summary.previewSnippet).toBe(
      'Opening aerial shot sweeping across a neon harbor at dusk.'
    )
    expect(summary.miniNodes).toHaveLength(4)
    expect(summary.miniEdges).toHaveLength(1)
    for (const node of summary.miniNodes) {
      expect(node.x).toBeGreaterThanOrEqual(0)
      expect(node.x + node.w).toBeLessThanOrEqual(320)
      expect(node.y).toBeGreaterThanOrEqual(0)
      expect(node.y + node.h).toBeLessThanOrEqual(200)
    }
  })

  it('validates, caps, and collects storage keys from node resultHistory while rejecting inline media URLs', () => {
    const base = createEmptyCanvasDocument('History test')
    const manyEntries: CanvasNodeResultHistoryEntry[] = Array.from(
      { length: MAX_NODE_RESULT_HISTORY + 4 },
      (_, idx) => ({
        id: `ver_${idx}`,
        createdAt: 1000 + idx,
        status: 'succeeded',
        thumbnailKey: idx === 0 ? 'thumb_hist_0' : undefined,
        media:
          idx === 0
            ? {
                source: 'local-blob',
                blobId: 'blob_hist_0',
                name: 'v0.png',
                mimeType: 'image/png',
                bytes: 128,
              }
            : {
                source: 'external-url',
                url: `https://cdn.example.com/v${idx}.png`,
              },
      })
    )
    const doc: CanvasDocumentV1 = {
      ...base,
      nodes: [
        {
          id: 'vid_1',
          type: 'video',
          position: { x: 0, y: 0 },
          width: 400,
          height: 225,
          data: {
            kind: 'video',
            title: 'Shot 1',
            status: 'failed',
            error: 'timeout',
            resultHistory: manyEntries,
          },
        },
      ],
    }

    const cleaned = sanitizeAndValidateDocument(doc)
    expect(cleaned.nodes[0]?.data.resultHistory).toHaveLength(
      MAX_NODE_RESULT_HISTORY
    )
    const refs = collectReferencedStorageKeys([cleaned])
    expect(refs.blobIds.has('blob_hist_0')).toBe(true)
    expect(refs.thumbKeys.has('thumb_hist_0')).toBe(true)

    const withInlineHistory: CanvasDocumentV1 = {
      ...base,
      nodes: [
        {
          id: 'img_bad',
          type: 'image',
          position: { x: 0, y: 0 },
          width: 300,
          height: 300,
          data: {
            kind: 'image',
            title: 'Bad hist',
            resultHistory: [
              {
                id: 'ver_bad',
                createdAt: 1,
                status: 'succeeded',
                media: {
                  source: 'external-url',
                  url: 'data:image/png;base64,iVBORw0KGgo=',
                },
              },
            ],
          },
        },
      ],
    }
    expect(() => sanitizeAndValidateDocument(withInlineHistory)).toThrow(
      'CANVAS_INLINE_MEDIA_FORBIDDEN'
    )
  })

  it('detects whether any node intersects the viewport and classifies failure categories', () => {
    const nodes = [{ position: { x: 100, y: 100 }, width: 300, height: 200 }]
    expect(
      hasAnyVisibleNodeInViewport(
        nodes,
        { x: 0, y: 0, zoom: 1 },
        { width: 800, height: 600 }
      )
    ).toBe(true)
    expect(
      hasAnyVisibleNodeInViewport(
        nodes,
        { x: -1000, y: -1000, zoom: 1 },
        { width: 800, height: 600 }
      )
    ).toBe(false)
    expect(
      hasAnyVisibleNodeInViewport(
        [],
        { x: -1000, y: -1000, zoom: 1 },
        { width: 800, height: 600 }
      )
    ).toBe(true)
    // Node fully behind an expanded right Agent drawer (width 414px) counts as offscreen.
    expect(
      hasAnyVisibleNodeInViewport(
        [{ position: { x: 900, y: 100 }, width: 250, height: 200 }],
        { x: 0, y: 0, zoom: 1 },
        { width: 1280, height: 720 },
        { right: 414 }
      )
    ).toBe(false)
    // Without the right drawer open, that exact same node is visible.
    expect(
      hasAnyVisibleNodeInViewport(
        [{ position: { x: 900, y: 100 }, width: 250, height: 200 }],
        { x: 0, y: 0, zoom: 1 },
        { width: 1280, height: 720 }
      )
    ).toBe(true)
    // Node fully behind an expanded left Library drawer (width 388px) counts as offscreen.
    expect(
      hasAnyVisibleNodeInViewport(
        [{ position: { x: 40, y: 100 }, width: 300, height: 200 }],
        { x: 0, y: 0, zoom: 1 },
        { width: 1280, height: 720 },
        { left: 388 }
      )
    ).toBe(false)

    expect(classifyCanvasFailureReason('insufficient quota', true).category).toBe(
      'quota'
    )
    expect(
      classifyCanvasFailureReason('图片可能涉及版权限制', false).category
    ).toBe('policy')
    expect(classifyCanvasFailureReason('Request timed out', false).category).toBe(
      'timeout'
    )
    expect(classifyCanvasFailureReason('429 rate limit', false).category).toBe(
      'rate_limit'
    )
    expect(
      classifyCanvasFailureReason(
        '剩余云端空间可能不足以容纳更多并发生成任务，请等待进行中的任务完成、清理空间或切换本地存储。',
        false
      )
    ).toEqual({ category: 'generic', titleKey: null, hintKey: null })
    expect(
      classifyCanvasFailureReason(
        'Remaining cloud storage may not fit additional concurrent generations.',
        false
      )
    ).toEqual({ category: 'generic', titleKey: null, hintKey: null })
    expect(classifyCanvasFailureReason('Unknown error', false).category).toBe(
      'generic'
    )
  })
})
