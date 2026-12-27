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
import { describe, expect, it } from 'vitest'

import {
  classifyModelCategory,
  filterByModelCategory,
  getMediaModelSubkind,
} from '../lib/model-category'
import type { PricingModel } from '../types'

function makeModel(overrides: Partial<PricingModel>): PricingModel {
  return {
    id: 1,
    model_name: 'claude-sonnet-4.5',
    quota_type: 0,
    model_ratio: 1.5,
    completion_ratio: 5,
    enable_groups: ['default'],
    ...overrides,
  }
}

describe('model-category classification', () => {
  it('classifies standard chat, vision-input, reasoning, and coding models as LLM', () => {
    const llms = [
      makeModel({
        model_name: 'claude-sonnet-4.5',
        tags: 'Vision,Tools,Reasoning',
        input_modalities: ['text', 'image'],
        output_modalities: ['text'],
        supported_endpoint_types: ['openai', 'anthropic'],
      }),
      makeModel({
        model_name: 'gpt-5.1',
        tags: 'Vision,Tools,Reasoning',
        supported_endpoint_types: ['openai', 'openai-response'],
      }),
      makeModel({
        model_name: 'gemini-3-pro',
        input_modalities: ['text', 'image', 'audio', 'video'],
        output_modalities: ['text'],
        supported_endpoint_types: ['openai', 'gemini'],
      }),
      makeModel({
        model_name: 'deepseek-v3.2',
        tags: 'Tools,Coding',
        supported_endpoint_types: ['openai'],
      }),
    ]

    for (const m of llms) {
      expect(classifyModelCategory(m)).toBe('llm')
    }
  })

  it('classifies image, video, audio, embedding, and task-plugin models into media with accurate subkinds', () => {
    const imageModel = makeModel({
      model_name: 'gpt-image-1',
      quota_type: 1,
      model_price: 0.04,
      tags: 'Image',
      supported_endpoint_types: ['image-generation'],
    })
    const videoTaskModel = makeModel({
      model_name: 'kling-v2-master',
      quota_type: 1,
      tags: 'Video',
      billing_usage_schema: { duration: { type: 'number', unit: 'second' } },
      billing_expr: 'tier(duration <= 5, fixed(0.35), fixed(0.70))',
      billing_mode: 'tiered_expr',
    })
    const audioModel = makeModel({
      model_name: 'tts-1-hd',
      quota_type: 0,
      tags: 'Audio,TTS',
    })
    const musicModel = makeModel({
      model_name: 'suno-v4',
      quota_type: 1,
      model_price: 0.08,
    })
    const embedModel = makeModel({
      model_name: 'text-embedding-3-large',
      quota_type: 0,
      capabilities: ['embeddings'],
    })

    expect(classifyModelCategory(imageModel)).toBe('media')
    expect(getMediaModelSubkind(imageModel)).toBe('image')

    expect(classifyModelCategory(videoTaskModel)).toBe('media')
    expect(getMediaModelSubkind(videoTaskModel)).toBe('video')

    expect(classifyModelCategory(audioModel)).toBe('media')
    expect(getMediaModelSubkind(audioModel)).toBe('audio')

    expect(classifyModelCategory(musicModel)).toBe('media')
    expect(getMediaModelSubkind(musicModel)).toBe('audio')

    expect(classifyModelCategory(embedModel)).toBe('media')
    expect(getMediaModelSubkind(embedModel)).toBe('embedding')

    const all = [
      makeModel({ model_name: 'claude-sonnet-4.5' }),
      imageModel,
      videoTaskModel,
      audioModel,
      embedModel,
    ]
    expect(filterByModelCategory(all, 'llm')).toHaveLength(1)
    expect(filterByModelCategory(all, 'media')).toHaveLength(4)
    expect(filterByModelCategory(all, 'media', 'video')).toEqual([
      videoTaskModel,
    ])
    expect(filterByModelCategory(all, 'media', 'task')).toEqual([
      videoTaskModel,
    ])
    expect(filterByModelCategory(all, 'all')).toHaveLength(5)
  })
})
