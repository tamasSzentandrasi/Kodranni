import { generateKeyPairSync, sign as nodeSign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { handleDiscordInteraction } from '../src/discord.js';
import { handleEdgeRequest, type EdgeEnv } from '../src/handler.js';

function keypair() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const jwk = publicKey.export({ format: 'jwk' });
  const pubHex = Buffer.from(jwk.x as string, 'base64url').toString('hex');
  return { pubHex, privateKey };
}

function signedRequest(
  priv: ReturnType<typeof generateKeyPairSync>['privateKey'],
  body: string,
  ts = String(Math.floor(Date.now() / 1000)),
) {
  const sig = nodeSign(null, Buffer.from(ts + body), priv).toString('hex');
  return new Request('https://kodranni.com/interactions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-signature-ed25519': sig,
      'x-signature-timestamp': ts,
    },
    body,
  });
}

class MemoryKv {
  store = new Map<string, string>();
  async get(key: string) {
    return this.store.get(key) ?? null;
  }
  async put(key: string, value: string) {
    this.store.set(key, value);
  }
}

describe('Discord HTTP', () => {
  it('rejects a bad signature', async () => {
    const { pubHex } = keypair();
    const res = await handleDiscordInteraction(
      new Request('https://kodranni.com/interactions', {
        method: 'POST',
        headers: {
          'x-signature-ed25519': '00'.repeat(64),
          'x-signature-timestamp': '1',
        },
        body: '{}',
      }),
      { CAMPAIGNS: new MemoryKv(), DISCORD_PUBLIC_KEY: pubHex },
    );
    expect(res.status).toBe(401);
  });

  it('rejects a signed interaction whose timestamp is ten minutes old', async () => {
    const { pubHex, privateKey } = keypair();
    const old = String(Math.floor(Date.now() / 1000) - 600);
    const res = await handleDiscordInteraction(signedRequest(privateKey, JSON.stringify({ type: 1 }), old), {
      CAMPAIGNS: new MemoryKv(),
      DISCORD_PUBLIC_KEY: pubHex,
    });
    expect(res.status).toBe(401);
  });

  it('forwards one interaction id once', async () => {
    const { pubHex, privateKey } = keypair();
    const kv = new MemoryKv();
    await kv.put('campaign:aspalath:origin', 'https://origin-aspalath.kodranni.com');
    await kv.put('guild:9:channel:8', 'aspalath');
    const body = JSON.stringify({
      type: 2,
      id: 'ix-replay-once',
      guild_id: '9',
      channel_id: '8',
      data: { name: 'roll' },
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const env = {
      CAMPAIGNS: kv,
      DEVICE_KEYS: new MemoryKv(),
      DEFAULT_CAMPAIGN: 'aspalath',
      DISCORD_PUBLIC_KEY: pubHex,
    };
    let calls = 0;
    const prev = globalThis.fetch;
    globalThis.fetch = async () => {
      calls += 1;
      return new Response('ok');
    };
    try {
      const first = await handleDiscordInteraction(signedRequest(privateKey, body, ts), env);
      const second = await handleDiscordInteraction(signedRequest(privateKey, body, ts), env);
      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(calls).toBe(1);
    } finally {
      globalThis.fetch = prev;
    }
  });

  it('does not forward an interaction to an origin that is not the minted tunnel', async () => {
    const { pubHex, privateKey } = keypair();
    const kv = new MemoryKv();
    await kv.put('campaign:aspalath:origin', 'http://127.0.0.1:9');
    await kv.put('guild:9:channel:8', 'aspalath');
    const body = JSON.stringify({
      type: 2,
      id: 'ix-bad-origin',
      guild_id: '9',
      channel_id: '8',
      data: { name: 'roll' },
    });
    const ts = String(Math.floor(Date.now() / 1000));
    let calls = 0;
    const prev = globalThis.fetch;
    globalThis.fetch = async () => {
      calls += 1;
      return new Response('ok');
    };
    try {
      const res = await handleDiscordInteraction(signedRequest(privateKey, body, ts), {
        CAMPAIGNS: kv,
        DEVICE_KEYS: new MemoryKv(),
        DEFAULT_CAMPAIGN: 'aspalath',
        DISCORD_PUBLIC_KEY: pubHex,
      });
      expect(res.status).toBe(200);
      const payload = (await res.json()) as { data?: { content?: string } };
      expect(payload.data?.content).toContain('not live');
      expect(calls).toBe(0);
    } finally {
      globalThis.fetch = prev;
    }
  });

  it('PONGs a PING', async () => {
    const { pubHex, privateKey } = keypair();
    const body = JSON.stringify({ type: 1 });
    const res = await handleDiscordInteraction(signedRequest(privateKey, body), {
      CAMPAIGNS: new MemoryKv(),
      DISCORD_PUBLIC_KEY: pubHex,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ type: 1 });
  });

  it('answers skill autocomplete from the domain catalog', async () => {
    const { pubHex, privateKey } = keypair();
    const body = JSON.stringify({
      type: 4,
      data: { name: 'roll', options: [{ name: 'skill', value: 'cra', focused: true }] },
    });
    const res = await handleDiscordInteraction(signedRequest(privateKey, body), {
      CAMPAIGNS: new MemoryKv(),
      DISCORD_PUBLIC_KEY: pubHex,
    });
    const json = (await res.json()) as { type: number; data: { choices: { value: string }[] } };
    expect(json.type).toBe(8);
    expect(json.data.choices.length).toBeGreaterThan(0);
  });

  it('answers character autocomplete from the published snapshot', async () => {
    const { pubHex, privateKey } = keypair();
    const kv = new MemoryKv();
    await kv.put('guild:9:channel:8', 'aspalath');
    await kv.put(
      'campaign:aspalath:snapshot',
      JSON.stringify({
        characters: [
          { name: 'Jakov Bracco', status: 'active' },
          { name: 'Caterina Vesper', status: 'dead' },
        ],
      }),
    );
    const body = JSON.stringify({
      type: 4,
      guild_id: '9',
      channel_id: '8',
      data: { name: 'roll', options: [{ name: 'character', value: 'jak', focused: true }] },
    });
    const res = await handleDiscordInteraction(signedRequest(privateKey, body), {
      CAMPAIGNS: kv,
      DISCORD_PUBLIC_KEY: pubHex,
    });
    const json = (await res.json()) as { type: number; data: { choices: { value: string }[] } };
    expect(json.data.choices.map((c) => c.value)).toEqual(['Jakov Bracco']);
  });

  it('replies that an unbound server is not a table', async () => {
    const { pubHex, privateKey } = keypair();
    const kv = new MemoryKv();
    const body = JSON.stringify({ type: 2, guild_id: '1', channel_id: '2', data: { name: 'roll' } });
    const res = await handleEdgeRequest(signedRequest(privateKey, body), {
      CAMPAIGNS: kv,
      DEVICE_KEYS: new MemoryKv(),
      DEFAULT_CAMPAIGN: 'vardmark',
      DISCORD_PUBLIC_KEY: pubHex,
    } as EdgeEnv);
    const json = (await res.json()) as { type: number; data: { content: string } };
    expect(json.type).toBe(4);
    expect(json.data.content).toContain('not bound to a Kodranni table');
  });

  it('replies dark when origin is unset', async () => {
    const { pubHex, privateKey } = keypair();
    const kv = new MemoryKv();
    await kv.put('guild:1:channel:2', 'vardmark');
    const body = JSON.stringify({ type: 2, guild_id: '1', channel_id: '2', data: { name: 'roll' } });
    const res = await handleEdgeRequest(signedRequest(privateKey, body), {
      CAMPAIGNS: kv,
      DEVICE_KEYS: new MemoryKv(),
      DEFAULT_CAMPAIGN: 'vardmark',
      DISCORD_PUBLIC_KEY: pubHex,
    } as EdgeEnv);
    const json = (await res.json()) as { type: number; data: { content: string } };
    expect(json.type).toBe(4);
    expect(json.data.content).toContain('not live');
  });
});
