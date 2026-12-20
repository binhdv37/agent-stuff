import { stringify } from 'yaml';
import type { Asset } from '../core/src/index.js';
import type { OutputFile } from './types.js';
export function markdown(metadata: object, body: string): Buffer {
  return Buffer.from(`---\n${stringify(metadata)}---\n\n${body}`);
}
export function skillFiles(asset: Asset, metadata: object): OutputFile[] {
  return [
    { asset: asset.key, path: `skills/${asset.definition.id}/SKILL.md`, content: markdown(metadata, asset.body) },
    ...[...asset.resources].map(([name, content]) => ({ asset: asset.key, path: `skills/${asset.definition.id}/${name}`, content })),
  ];
}
