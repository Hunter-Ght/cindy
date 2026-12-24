/**
 * 本地定制(见 docs/local/cc-care-custom-branch.md「保留旧版 Claude 模型」):Claude Code 的 /model 菜单
 * 每个系列只列当前版本,新版本上架后旧版本从 Cindy 的列表里消失,但它仍可用型号 ID 启动。
 * 这里记住每个供应商见过的 Claude 模型,菜单里不再出现时追加在当前模型之后,说明前缀「旧版 · 」。
 * 只在读取出口生效,不改上游的探测结果与缓存;当前列表为空(未连接)时不追加。
 */
import { app } from 'electron';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import type { CatalogModel } from '@cindy/model-providers';

export const RETAINED_CLAUDE_MODEL_PREFIX = '旧版 · ';

interface RetainedStore {
  v: 1;
  scopes: Record<string, Record<string, CatalogModel>>;
}

let store: RetainedStore | null = null;
let revision = 0;
let writeQueue: Promise<void> = Promise.resolve();
let tempSequence = 0;
// 上游测试按「列表整体替换」断言;测试环境里默认关闭,只在本定制的测试里打开,免得改上游测试文件。
let enabled = process.env.VITEST !== 'true';
const memo = new WeakMap<readonly CatalogModel[], { scope: string; revision: number; output: readonly CatalogModel[] }>();

function storeFile(): string {
  return path.join(app.getPath('userData'), 'model-discovery', 'cc-care-retained-claude-models.json');
}

function isStoredModel(value: unknown): value is CatalogModel {
  const model = value as CatalogModel | null;
  return !!model && typeof model === 'object' && typeof model.id === 'string' && model.id.startsWith('claude-')
    && typeof model.name === 'string' && typeof model.contextWindow === 'number' && Array.isArray(model.efforts);
}

function loadStore(): RetainedStore {
  if (store) return store;
  const next: RetainedStore = { v: 1, scopes: {} };
  try {
    const raw = JSON.parse(fs.readFileSync(storeFile(), 'utf-8')) as { scopes?: unknown };
    if (raw.scopes && typeof raw.scopes === 'object') {
      for (const [scope, models] of Object.entries(raw.scopes as Record<string, unknown>)) {
        if (!models || typeof models !== 'object') continue;
        const valid = Object.entries(models as Record<string, unknown>)
          .filter(([id, model]) => isStoredModel(model) && model.id === id);
        if (valid.length) next.scopes[scope] = Object.fromEntries(valid) as Record<string, CatalogModel>;
      }
    }
  } catch {
    // 文件不存在或损坏:从空开始。
  }
  store = next;
  return store;
}

function persist(): void {
  const payload = JSON.stringify(loadStore(), null, 2);
  writeQueue = writeQueue.then(async () => {
    const file = storeFile();
    const temp = `${file}.${process.pid}.${(tempSequence += 1)}.tmp`;
    try {
      await fsp.mkdir(path.dirname(file), { recursive: true });
      await fsp.writeFile(temp, payload, 'utf-8');
      await fsp.rename(temp, file);
    } finally {
      await fsp.rm(temp, { force: true }).catch(() => undefined);
    }
  }).catch(() => undefined);
}

function asRetained(model: CatalogModel, sortOrder: number): CatalogModel {
  const description = `${RETAINED_CLAUDE_MODEL_PREFIX}${model.description ?? model.name}`;
  return {
    ...model,
    description,
    discoveredMetadata: { ...model.discoveredMetadata, description },
    sortOrder,
    status: 'active',
  };
}

/** 记下 `current` 里的模型,并把这个供应商以前见过、现在不在列表里的 Claude 模型追加在后面。 */
export function retainClaudeModels(scope: string, current: readonly CatalogModel[]): readonly CatalogModel[] {
  if (!enabled || current.length === 0) return current;
  const cached = memo.get(current);
  if (cached && cached.scope === scope && cached.revision === revision) return cached.output;
  const seen = (loadStore().scopes[scope] ??= {});
  let changed = false;
  for (const model of current) {
    if (!model.id.startsWith('claude-') || isDeepStrictEqual(seen[model.id], model)) continue;
    seen[model.id] = model;
    changed = true;
  }
  if (changed) {
    revision += 1;
    persist();
  }
  const currentIds = new Set(current.map(model => model.id));
  const legacy = Object.values(seen)
    .filter(model => !currentIds.has(model.id))
    .sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true }))
    .map((model, index) => asRetained(model, current.length + index));
  const output = legacy.length ? [...current, ...legacy] : current;
  memo.set(current, { scope, revision, output });
  return output;
}

export function waitForRetainedClaudeModelsIdleForTest(): Promise<void> {
  return writeQueue;
}

export function resetRetainedClaudeModelsForTest(): void {
  enabled = true;
  store = null;
  revision += 1;
}
