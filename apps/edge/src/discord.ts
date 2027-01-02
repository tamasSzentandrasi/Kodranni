import { filterSkillSuggestions } from '@kodranni/domain';
import { mintedTunnelOrigin } from './tunnel-mint.js';

type Kv = { get(key: string): Promise<string | null> };
type EdgeLike = {
  CAMPAIGNS: Kv;
  DEVICE_KEYS?: Kv;
  DEFAULT_CAMPAIGN?: string;
  DISCORD_PUBLIC_KEY?: string;
};

/** A captured interaction keeps its signed timestamp. Older than this is a replay. */
const DISCORD_MAX_SKEW_SEC = 5 * 60;

const seenInteractionAt = new Map<string, number>();

function discordTimestampFresh(timestamp: string, nowMs = Date.now()): boolean {
  if (!/^\d{1,12}$/.test(timestamp)) return false;
  const sec = Number(timestamp);
  const skew = Math.abs(nowMs / 1000 - sec);
  return Number.isFinite(sec) && skew <= DISCORD_MAX_SKEW_SEC;
}

/** True when this isolate already forwarded that interaction. */
function interactionAlreadyForwarded(id: string, nowMs = Date.now()): boolean {
  const cutoff = nowMs - DISCORD_MAX_SKEW_SEC * 1000;
  for (const [key, at] of seenInteractionAt) {
    if (at < cutoff) seenInteractionAt.delete(key);
  }
  if (seenInteractionAt.has(id)) return true;
  seenInteractionAt.set(id, nowMs);
  return false;
}

const PING = 1;
const COMPONENT = 3;
const AUTOCOMPLETE = 4;
const PONG = 1;
const CHANNEL_MESSAGE = 4;
const DEFERRED_CHANNEL = 5;
const AUTOCOMPLETE_RESULT = 8;
const DEFERRED_UPDATE = 6;
const FLAG_EPHEMERAL = 1 << 6;

export async function handleDiscordInteraction(
  request: Request,
  env: EdgeLike,
  waitUntil?: (p: Promise<unknown>) => void,
): Promise<Response> {
  const sig = request.headers.get('x-signature-ed25519');
  const ts = request.headers.get('x-signature-timestamp');
  const raw = await request.text();
  const pub = env.DISCORD_PUBLIC_KEY?.trim();
  if (!sig || !ts || !pub) return new Response('Bad request signature.', { status: 401 });
  if (!(await verifyDiscord(pub, ts, raw, sig))) {
    return new Response('Bad request signature.', { status: 401 });
  }
  if (!discordTimestampFresh(ts)) {
    return new Response('Bad request signature.', { status: 401 });
  }
  let ix: DiscordIx;
  try {
    ix = JSON.parse(raw) as DiscordIx;
  } catch {
    return json({ error: 'invalid json' }, 400);
  }
  if (ix.type === PING) return json({ type: PONG });
  if (ix.type === AUTOCOMPLETE) {
    return json({ type: AUTOCOMPLETE_RESULT, data: { choices: await autocompleteChoices(env, ix) } });
  }

  const campaign = await campaignForChannel(env, ix.guild_id, ix.channel_id);
  if (!campaign) {
    return json({
      type: CHANNEL_MESSAGE,
      data: {
        flags: FLAG_EPHEMERAL,
        content: 'This channel is not bound to a Kodranni table.',
      },
    });
  }
  const stored = await env.CAMPAIGNS.get(`campaign:${campaign}:origin`);
  const origin = stored ? mintedTunnelOrigin(campaign, stored) : null;
  if (!origin) {
    const archive = archiveUrl(request, campaign);
    return json({
      type: CHANNEL_MESSAGE,
      data: {
        flags: FLAG_EPHEMERAL,
        content: `The table is not live. Archive: ${archive}`,
      },
    });
  }
  const deferred =
    ix.type === COMPONENT
      ? { type: DEFERRED_UPDATE }
      : { type: DEFERRED_CHANNEL, data: { flags: FLAG_EPHEMERAL } };
  if (ix.id && interactionAlreadyForwarded(ix.id)) return json(deferred);
  const work = forwardToHost(origin, campaign, raw, env).catch(() => undefined);
  if (waitUntil) waitUntil(work);
  else void work;
  return json(deferred);
}

type DiscordIx = {
  id?: string;
  type: number;
  guild_id?: string;
  channel_id?: string;
  token?: string;
  application_id?: string;
  data?: { name?: string; options?: { name: string; value?: string; focused?: boolean }[] };
};

async function autocompleteChoices(
  env: EdgeLike,
  ix: DiscordIx,
): Promise<{ name: string; value: string }[]> {
  const focused = ix.data?.options?.find((o) => o.focused);
  if (focused?.name === 'character') return characterChoices(env, ix, String(focused.value ?? ''));
  return skillChoices(ix);
}

async function characterChoices(
  env: EdgeLike,
  ix: DiscordIx,
  query: string,
): Promise<{ name: string; value: string }[]> {
  const campaign = await campaignForChannel(env, ix.guild_id, ix.channel_id);
  if (!campaign) return [];
  const raw = await env.CAMPAIGNS.get(`campaign:${campaign}:snapshot`);
  if (!raw) return [];
  let names: string[] = [];
  try {
    const snap = JSON.parse(raw) as { characters?: { name?: string; status?: string }[] };
    names = (snap.characters ?? [])
      .filter((ch) => ch.name && ch.status !== 'dead')
      .map((ch) => ch.name as string);
  } catch {
    return [];
  }
  const q = query.trim().toLowerCase();
  return names
    .filter((name) => !q || name.toLowerCase().includes(q))
    .slice(0, 25)
    .map((name) => ({ name: name.slice(0, 100), value: name.slice(0, 100) }));
}

function skillChoices(ix: DiscordIx): { name: string; value: string }[] {
  const focused = ix.data?.options?.find((o) => o.focused) ?? ix.data?.options?.find((o) => o.name === 'skill');
  const q = String(focused?.value ?? '');
  return filterSkillSuggestions(q, 25).map((p) => ({
    name: `${p.name} · ${p.foundation}`.slice(0, 100),
    value: p.value.slice(0, 100),
  }));
}

async function campaignForChannel(
  env: EdgeLike,
  guildId?: string,
  channelId?: string,
): Promise<string | null> {
  if (!guildId || !channelId) return null;
  const mapped = await env.CAMPAIGNS.get(`guild:${guildId}:channel:${channelId}`);
  return mapped?.trim() || null;
}

function archiveUrl(request: Request, campaign: string): string {
  const host = new URL(request.url).hostname.toLowerCase();
  if (
    host === `${campaign}.kodranni.com` ||
    host === 'demo.kodranni.com' ||
    host === 'play.kodranni.com'
  ) {
    return `https://${host}/community/`;
  }
  return `https://${campaign}.kodranni.com/community/`;
}

async function forwardToHost(
  origin: string,
  campaign: string,
  raw: string,
  env: EdgeLike & { DEVICE_KEYS?: { get(key: string): Promise<string | null> } },
): Promise<void> {
  const dest = new URL('/internal/discord', origin);
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-kodranni-campaign': campaign,
  };
  const deviceKey = env.DEVICE_KEYS ? await env.DEVICE_KEYS.get(campaign) : null;
  if (deviceKey) {
    headers.authorization = `Bearer ${campaign}:${await hmacHexLocal(deviceKey, raw)}`;
  }
  await fetch(dest, {
    method: 'POST',
    headers,
    body: raw,
    signal: AbortSignal.timeout(12_000),
  });
}

async function verifyDiscord(
  publicKeyHex: string,
  timestamp: string,
  body: string,
  signatureHex: string,
): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      hexToBytes(publicKeyHex),
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    const msg = new TextEncoder().encode(timestamp + body);
    return await crypto.subtle.verify({ name: 'Ed25519' }, key, hexToBytes(signatureHex), msg);
  } catch {
    return false;
  }
}

async function hmacHexLocal(key: string, data: string): Promise<string> {
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const h = hex.trim().replace(/^0x/, '');
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
