import type { ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { productionNightIo } from '../src/night.js';
import { localHttpUrlFromBind, parseCloudflaredUrl, startCloudflaredTokenTunnel } from '../src/tunnel.js';

const spawnMock = vi.hoisted(() => vi.fn());

vi.mock('node:child_process', () => ({
  spawn: spawnMock,
}));

describe('parseCloudflaredUrl', () => {
  it('extracts trycloudflare hostname from log noise', () => {
    const log = `
2026-08-14T12:00:00Z INF Thank you for trying Cloudflare Tunnel.
2026-08-14T12:00:01Z INF |  https://random-words-here.trycloudflare.com                                 |
2026-08-14T12:00:01Z INF Connection registered
`;
    expect(parseCloudflaredUrl(log)).toBe('https://random-words-here.trycloudflare.com');
  });

  it('returns undefined when absent', () => {
    expect(parseCloudflaredUrl('no url here')).toBeUndefined();
  });

  it('strips trailing slash', () => {
    expect(parseCloudflaredUrl('visit https://abc.trycloudflare.com/ now')).toBe(
      'https://abc.trycloudflare.com',
    );
  });
});

describe('localHttpUrlFromBind', () => {
  it('prefixes http for host:port', () => {
    expect(localHttpUrlFromBind('127.0.0.1:8742')).toBe('http://127.0.0.1:8742');
  });
});

describe('startCloudflaredTokenTunnel', () => {
  const servers: Server[] = [];
  const children: ChildProcess[] = [];
  let home = '';

  afterEach(async () => {
    for (const child of children.splice(0)) child.emit('exit', 0);
    await Promise.all(
      servers.splice(0).map(
        (server) =>
          new Promise<void>((resolve) => {
            server.close(() => resolve());
          }),
      ),
    );
    if (home) rmSync(home, { recursive: true, force: true });
    spawnMock.mockReset();
  });

  function fakeChild(pid: number | null = 77): ChildProcess {
    const child = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      ...(pid == null ? {} : { pid }),
    }) as ChildProcess;
    children.push(child);
    return child;
  }

  function readyServer(port: number, status: () => number): void {
    const server = createServer((req, res) => {
      res.writeHead(req.url === '/ready' ? status() : 404);
      res.end();
    });
    servers.push(server);
    server.listen(port, '127.0.0.1');
  }

  it('token tunnel url stays pending until metrics ready', async () => {
    home = mkdtempSync(join(tmpdir(), 'kod-token-'));
    const logPath = join(home, 'tunnel.log');
    let hits = 0;
    spawnMock.mockImplementation((_bin: string, args: string[]) => {
      const metrics = args[args.indexOf('--metrics') + 1] ?? '';
      const port = Number(metrics.split(':')[1]);
      readyServer(port, () => (hits++ === 0 ? 503 : 200));
      return fakeChild();
    });
    const handle = await startCloudflaredTokenTunnel({
      cloudflaredBin: '/usr/bin/cloudflared',
      token: 'secret-token',
      logPath,
      publicUrl: 'https://lantern-watch.kodranni.com/',
      readyTimeoutMs: 2_000,
    });
    expect(handle.mode).toBe('token');
    let settled = false;
    const waiting = handle.url.then((url) => {
      settled = true;
      return url;
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(settled).toBe(false);
    await expect(waiting).resolves.toBe('https://lantern-watch.kodranni.com');
    const log = readFileSync(logPath, 'utf8');
    expect(log).toContain('[redacted]');
    expect(log).not.toContain('secret-token');
    const args = spawnMock.mock.calls[0]?.[1] as string[];
    expect(args).toContain('--metrics');
    expect(args).toContain('--token');
    expect(args).toContain('secret-token');
  });

  it('rejects when cloudflared exits before the metrics ready check', async () => {
    home = mkdtempSync(join(tmpdir(), 'kod-token-'));
    const child = fakeChild();
    spawnMock.mockImplementation(() => child);
    const handle = await startCloudflaredTokenTunnel({
      cloudflaredBin: '/usr/bin/cloudflared',
      token: 'secret-token',
      logPath: join(home, 'tunnel.log'),
      publicUrl: 'https://lantern-watch.kodranni.com',
      readyTimeoutMs: 2_000,
    });
    setImmediate(() => child.emit('exit', 1));
    await expect(handle.url).rejects.toThrow('token cloudflared exited early (code 1)');
    expect(handle.mode).toBe('token');
  });

  it('rejects when metrics ready stays down through the timeout', async () => {
    home = mkdtempSync(join(tmpdir(), 'kod-token-'));
    spawnMock.mockImplementation((_bin: string, args: string[]) => {
      const metrics = args[args.indexOf('--metrics') + 1] ?? '';
      const port = Number(metrics.split(':')[1]);
      readyServer(port, () => 503);
      return fakeChild();
    });
    const handle = await startCloudflaredTokenTunnel({
      cloudflaredBin: '/usr/bin/cloudflared',
      token: 'secret-token',
      logPath: join(home, 'tunnel.log'),
      publicUrl: 'https://lantern-watch.kodranni.com',
      readyTimeoutMs: 350,
    });
    await expect(handle.url).rejects.toThrow('token cloudflared did not register a connection');
  });

  it('rejects a spawn error when cloudflared has no pid', async () => {
    home = mkdtempSync(join(tmpdir(), 'kod-token-'));
    const child = fakeChild(null);
    spawnMock.mockImplementation(() => child);
    const pending = productionNightIo('http://127.0.0.1:8742').startTunnel({
      bin: '/usr/bin/cloudflared',
      token: 'secret-token',
      logPath: join(home, 'tunnel.log'),
      publicUrl: 'https://lantern-watch.kodranni.com',
    });
    setImmediate(() => child.emit('error', new Error('spawn ENOENT')));
    await expect(pending).rejects.toThrow('spawn ENOENT');
  });
});
