import { spawn, execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import path from 'node:path';

const execute = promisify(execFile);
const pause = () => new Promise(resolve => setTimeout(resolve, 100));

export function openCodeEnvironment(home: string, project: string, inherited = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...inherited, HOME: home, PWD: project,
    XDG_CONFIG_HOME: path.join(home, '.config'), XDG_DATA_HOME: path.join(home, '.local/share'),
    XDG_CACHE_HOME: path.join(home, '.cache'), XDG_STATE_HOME: path.join(home, '.local/state') };
  for (const key of Object.keys(env)) if (key.startsWith('OPENCODE_') && key !== 'OPENCODE_API_KEY') delete env[key];
  return env;
}

export async function openCodeVersion(binary: string, cwd: string, env: NodeJS.ProcessEnv, timeout = 30000): Promise<string> {
  const result = await execute(binary, ['--version'], { cwd, env, timeout });
  const version = result.stdout.trim();
  if (!/^(?:opencode\s+)?v?2\./.test(version)) throw new Error('opencode-v2-required');
  return version;
}

// One private server per temporary context. Never attach to the user's service,
// inherit server credentials, or include raw runtime output in diagnostics.
export async function startOpenCode(binary: string, cwd: string, environment: NodeJS.ProcessEnv, timeout = 30000) {
  await openCodeVersion(binary, cwd, environment, timeout);
  const env = { ...environment, OPENCODE_PASSWORD: randomBytes(24).toString('hex') };
  const headers = { authorization: `Basic ${Buffer.from(`opencode:${env.OPENCODE_PASSWORD}`).toString('base64')}` };
  const child = spawn(binary, ['serve', '--hostname', '127.0.0.1', '--port', '0'], {
    cwd, env, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let url: string | undefined, spawnError: Error | undefined, closed = false;
  const exited = new Promise<void>(resolve => child.once('close', () => { closed = true; resolve(); }));
  child.on('error', error => { spawnError = error; });
  // The endpoint is the only retained part of server output (which may contain secrets).
  let buffer = '';
  child.stdout.on('data', chunk => {
    buffer = (buffer + chunk.toString()).slice(-4096);
    url ??= /server listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(buffer)?.[1];
    if (url) buffer = '';
  });
  child.stderr.on('data', () => {});
  async function close() {
    if (closed) return;
    child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), 2000);
    try { await exited; } finally { clearTimeout(timer); }
  }
  async function request<T>(route: string): Promise<T> {
    if (!url || closed) throw new Error('opencode-server-unavailable');
    const response = await fetch(new URL(route, url), { headers, signal: AbortSignal.timeout(timeout) });
    if (!response.ok) throw new Error(`opencode-api-http-${response.status}`);
    return await response.json() as T;
  }
  try {
    const deadline = Date.now() + timeout;
    while (!url) {
      if (spawnError) throw spawnError;
      if (closed) throw new Error('opencode-server-exited');
      if (Date.now() >= deadline) throw new Error('opencode-server-timeout');
      await pause();
    }
    const spec = await request<{ paths: Record<string, Record<string, { operationId?: string }>> }>('/openapi.json');
    async function list<T>(operation: string): Promise<T[]> {
      for (const [route, methods] of Object.entries(spec.paths)) {
        if (methods.get?.operationId !== operation) continue;
        const query = new URLSearchParams({ directory: cwd });
        return (await request<{ data: T[] }>(`${route}?${query}`)).data;
      }
      throw new Error(`opencode-operation-missing-${operation}`);
    }
    async function waitFor<T>(operation: string, ready: (items: T[]) => boolean): Promise<T[]> {
      const deadline = Date.now() + timeout;
      do {
        const items = await list<T>(operation);
        if (ready(items)) return items;
        await pause();
      } while (Date.now() < deadline);
      throw new Error(`opencode-catalog-timeout-${operation}`);
    }
    // A cold Location activates its config/plugins on first access.
    await waitFor('plugin.list', items => items.length > 0);
    return { list, waitFor, close, env, url };
  } catch (error) {
    await close();
    throw error;
  }
}

export type OpenCodeRule = { action: string; resource: string; effect: 'allow' | 'ask' | 'deny' };
export type OpenCodeAgent = { id: string; mode: string; permissions: OpenCodeRule[] };
export type OpenCodeSkill = { id: string; name: string; path: string; content: string; autoinvoke?: boolean };
