// 本地定制:保留旧版 Claude 模型(见 retainedClaudeModels.ts)。tier:unit,存储写在临时目录。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogModel } from '@cindy/model-providers';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retained-claude-'));
vi.mock('electron', () => ({ app: { getPath: () => dir } }));

import {
  RETAINED_CLAUDE_MODEL_PREFIX,
  resetRetainedClaudeModelsForTest,
  retainClaudeModels,
  waitForRetainedClaudeModelsIdleForTest,
} from '../retainedClaudeModels.js';

const model = (id: string, name: string): CatalogModel => ({
  id, name, description: `${name} · desc`, contextWindow: 1_000_000, efforts: ['high'], defaultEffort: 'high', status: 'active',
});
const opus55 = model('claude-opus-5-5', 'Opus 5.5');
const opus56 = model('claude-opus-5-6', 'Opus 5.6');
const sonnet = model('claude-sonnet-5-5', 'Sonnet 5.5');

beforeEach(() => {
  fs.rmSync(path.join(dir, 'model-discovery'), { recursive: true, force: true });
  resetRetainedClaudeModelsForTest();
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('retained Claude models', () => {
  it('keeps a model that left the Claude Code menu, after the current ones, marked as legacy', async () => {
    expect(retainClaudeModels('anthropic', [opus55, sonnet]).map(m => m.id)).toEqual(['claude-opus-5-5', 'claude-sonnet-5-5']);
    const next = retainClaudeModels('anthropic', [opus56, sonnet]);
    expect(next.map(m => m.id)).toEqual(['claude-opus-5-6', 'claude-sonnet-5-5', 'claude-opus-5-5']);
    const legacy = next[2]!;
    expect(legacy.description).toBe(`${RETAINED_CLAUDE_MODEL_PREFIX}Opus 5.5 · desc`);
    expect(legacy.discoveredMetadata?.description).toBe(legacy.description);
    expect(legacy.status).toBe('active');
    expect(legacy.sortOrder).toBe(2);

    await waitForRetainedClaudeModelsIdleForTest();
    resetRetainedClaudeModelsForTest();
    expect(retainClaudeModels('anthropic', [opus56]).map(m => m.id)).toEqual(['claude-opus-5-6', 'claude-sonnet-5-5', 'claude-opus-5-5']);
  });

  it('adds nothing when disconnected, keeps scopes apart and returns stable arrays', () => {
    retainClaudeModels('anthropic', [opus55]);
    expect(retainClaudeModels('anthropic', [])).toEqual([]);
    const other = [opus56];
    expect(retainClaudeModels('anthropic-sub-12345678', other)).toBe(other);
    const current = [opus56];
    const first = retainClaudeModels('anthropic', current);
    expect(retainClaudeModels('anthropic', current)).toBe(first);
  });

  it('shows a model back as current, without the legacy mark, when the menu lists it again', () => {
    retainClaudeModels('anthropic', [opus55]);
    retainClaudeModels('anthropic', [opus56]);
    const again = retainClaudeModels('anthropic', [opus55, opus56]);
    expect(again).toHaveLength(2);
    expect(again[0]!.description).toBe('Opus 5.5 · desc');
  });

  it('ignores a corrupt store file', () => {
    fs.mkdirSync(path.join(dir, 'model-discovery'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'model-discovery', 'cc-care-retained-claude-models.json'), '{not json');
    resetRetainedClaudeModelsForTest();
    expect(retainClaudeModels('anthropic', [opus56]).map(m => m.id)).toEqual(['claude-opus-5-6']);
  });
});
