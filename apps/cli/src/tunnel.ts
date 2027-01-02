import { type ChildProcess, spawn } from 'node:child_process';
import { createWriteStream, existsSync } from 'node:fs';
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { createServer } from 'node:net';
import { delimiter, join } from 'node:path';
import type { CampaignConfig, TunnelMode } from '@kodranni/store';
import {
  resolveNamedTunnelPublicUrl,
  resolveTunnelMode,
} from '@kodranni/store';

/** Extract Cloudflare quick-tunnel HTTPS URL from cloudflared log lines. */
export function parseCloudflaredUrl(chunk: string): string | undefined {
  const m = chunk.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\/?/i);
  if (!m?.[0]) return undefined;
  return m[0].replace(/\/$/, '');
}

export async function findCloudflared(): Promise<string | undefined> {
  const names =
    process.platform === 'win32' ? ['cloudflared.exe', 'cloudflared'] : ['cloudflared'];
  const pathEnv = process.env.PATH ?? '';
  for (const dir of pathEnv.split(delimiter)) {
    for (const name of names) {
      const full = join(dir, name);
      try {
        await access(full, constants.X_OK);
        return full;
      } catch {
        /* try next */
      }
      if (existsSync(full)) return full;
    }
  }
  return undefined;
}

interface TunnelHandle {
  child: ChildProcess;
  mode: TunnelMode | 'token';
  /** Resolves to the public URL once this start may be recorded. Rejects if cloudflared exits before that. */
  url: Promise<string>;
}

/** cloudflared's systemd unit uses TimeoutStartSec=15 and Type=notify. /ready is HTTP 200 when one edge connection is registered. */
const TOKEN_READY_TIMEOUT_MS = 15_000;
const READY_POLL_MS = 200;

function probeReady(port: number): Promise<number | undefined> {
  return new Promise((resolve) => {
    const req = httpRequest(
      { host: '127.0.0.1', port, path: '/ready', method: 'GET', timeout: 400 },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.on('error', () => resolve(undefined));
    req.on('timeout', () => {
      req.destroy();
      resolve(undefined);
    });
    req.end();
  });
}

function metricsPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address == null || typeof address === 'string') {
        server.close();
        reject(new Error('metrics port did not bind'));
        return;
      }
      const { port } = address;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

function spawnCloudflared(
  bin: string,
  args: string[],
  logPath: string,
): { child: ChildProcess; log: ReturnType<typeof createWriteStream> } {
  const log = createWriteStream(logPath, { flags: 'a' });
  const redacted = args.map((a, i) => (args[i - 1] === '--token' ? '[redacted]' : a)).join(' ');
  log.write(`\n--- ${new Date().toISOString()} cloudflared ${redacted} ---\n`);
  const child = spawn(bin, args, {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
  });
  return { child, log };
}

/**
 * Remotely-managed tunnel. The Worker minted the token.
 * The public URL is the campaign host. It is not parsed from the log.
 */
export async function startCloudflaredTokenTunnel(opts: {
  cloudflaredBin: string;
  token: string;
  logPath: string;
  publicUrl: string;
  readyTimeoutMs?: number;
}): Promise<TunnelHandle> {
  const port = await metricsPort();
  const publicUrl = opts.publicUrl.replace(/\/$/, '');
  const timeoutMs = opts.readyTimeoutMs ?? TOKEN_READY_TIMEOUT_MS;
  const { child, log } = spawnCloudflared(
    opts.cloudflaredBin,
    ['tunnel', '--no-autoupdate', '--metrics', `127.0.0.1:${port}`, 'run', '--token', opts.token],
    opts.logPath,
  );

  let settled = false;
  let resolveUrl!: (u: string) => void;
  let rejectUrl!: (e: Error) => void;
  const url = new Promise<string>((resolve, reject) => {
    resolveUrl = resolve;
    rejectUrl = reject;
  });
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    rejectUrl(new Error('token cloudflared did not register a connection'));
  }, timeoutMs);
  const finishOk = () => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    resolveUrl(publicUrl);
  };
  const finishErr = (err: Error) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    rejectUrl(err);
  };

  const poll = async () => {
    while (!settled) {
      const status = await probeReady(port);
      if (status === 200) {
        finishOk();
        return;
      }
      if (settled) return;
      await new Promise((r) => setTimeout(r, READY_POLL_MS));
    }
  };
  void poll().catch((err: unknown) => {
    finishErr(err instanceof Error ? err : new Error(String(err)));
  });

  child.stdout?.on('data', (buf: Buffer) => log.write(buf));
  child.stderr?.on('data', (buf: Buffer) => log.write(buf));
  child.on('error', (err) => {
    log.write(`\n[error] ${err.message}\n`);
    finishErr(err);
  });
  child.on('exit', (code) => {
    if (!log.writableEnded) {
      log.write(`\n[exit] code=${code}\n`);
      log.end();
    }
    finishErr(new Error(`token cloudflared exited early (code ${code})`));
  });

  return { child, mode: 'token', url };
}

/**
 * Named tunnel bound to the Storyteller’s domain/subdomain (Cloudflare DNS).
 * Public URL comes from campaign config, not from trycloudflare.com.
 *
 * Prefer token (dashboard install command): cloudflared tunnel run --token …
 * Or: cloudflared tunnel run <name>  /  --config path run
 */
export function startCloudflaredNamedTunnel(opts: {
  cloudflaredBin: string;
  logPath: string;
  publicUrl: string;
  token?: string;
  tunnelName?: string;
  configPath?: string;
}): TunnelHandle {
  const args: string[] = ['tunnel'];
  if (opts.configPath) {
    args.push('--config', opts.configPath, 'run');
  } else if (opts.token) {
    args.push('run', '--token', opts.token);
  } else if (opts.tunnelName) {
    args.push('run', opts.tunnelName);
  } else {
    throw new Error(
      'named tunnel needs cloudflare_tunnel_token, cloudflare_tunnel_name, or cloudflare_tunnel_config',
    );
  }

  const { child, log } = spawnCloudflared(opts.cloudflaredBin, args, opts.logPath);

  let settled = false;
  let resolveUrl!: (u: string) => void;
  let rejectUrl!: (e: Error) => void;
  const url = new Promise<string>((resolve, reject) => {
    resolveUrl = resolve;
    rejectUrl = reject;
  });

  // Named tunnel URL is known a priori; resolve after process stays up briefly.
  // Also stream logs; fail if process exits immediately.
  const settleOk = () => {
    if (settled) return;
    settled = true;
    resolveUrl(opts.publicUrl.replace(/\/$/, ''));
  };
  const timer = setTimeout(settleOk, 1500);

  const onData = (buf: Buffer) => {
    log.write(buf.toString('utf8'));
  };
  child.stdout?.on('data', onData);
  child.stderr?.on('data', onData);
  child.on('error', (err) => {
    clearTimeout(timer);
    log.write(`\n[error] ${err.message}\n`);
    if (!settled) {
      settled = true;
      rejectUrl(err);
    }
  });
  child.on('exit', (code) => {
    clearTimeout(timer);
    log.write(`\n[exit] code=${code}\n`);
    log.end();
    if (!settled) {
      settled = true;
      rejectUrl(
        new Error(
          `named cloudflared exited early (code ${code}). Check DNS route, tunnel credentials, and ingress → ${opts.publicUrl}`,
        ),
      );
    }
  });

  return { child, mode: 'named', url };
}

export function localHttpUrlFromBind(liveBind: string): string {
  const host =
    liveBind.startsWith('127.0.0.1') || liveBind.startsWith('localhost')
      ? liveBind
      : liveBind.includes(':')
        ? liveBind
        : `127.0.0.1:${liveBind}`;
  return `http://${host}`;
}

export function tunnelCredentialsFromConfig(
  cfg: CampaignConfig,
  env: NodeJS.ProcessEnv = process.env,
): {
  mode: TunnelMode;
  token?: string;
  tunnelName?: string;
  configPath?: string;
  publicUrl?: string;
} {
  const mode = resolveTunnelMode(cfg, env);
  const token = env.KODRANNI_CF_TUNNEL_TOKEN ?? cfg.cloudflareTunnelToken;
  const tunnelName = cfg.cloudflareTunnelName;
  const configPath = cfg.cloudflareTunnelConfig;
  let publicUrl: string | undefined;
  if (mode === 'named') {
    publicUrl = resolveNamedTunnelPublicUrl(cfg);
  }
  return { mode, token, tunnelName, configPath, publicUrl };
}
