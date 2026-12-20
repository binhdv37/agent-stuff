import type { Asset } from '../core/src/index.js';
export const adapterIds = ['opencode', 'codex', 'claude-code', 'pi'] as const;
export type AdapterId = typeof adapterIds[number];
export type CompatibilityNotice = { field: string; reason: string; effect: string };
export type CompatibilityIssue = CompatibilityNotice & { status: 'limited' | 'unsupported' };
export type Compatibility = {
  asset: string; status: 'supported' | 'limited' | 'unsupported'; reason: string;
  issues: CompatibilityIssue[];
  notices: CompatibilityNotice[];
};
export type OutputFile = { asset: string; path: string; content: Buffer };
export interface Adapter {
  id: AdapterId;
  version: number;
  supportedContractVersions: readonly number[];
  directories: { global: string; project: string };
  agentDirectory?: string;
  check(asset: Asset, catalog: Map<string, Asset>): Compatibility;
  render(asset: Asset, catalog: Map<string, Asset>): OutputFile[];
}
