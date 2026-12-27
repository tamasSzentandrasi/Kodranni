import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { MIGRATIONS, SCHEMA_VERSION } from './schema.js';
import type {
  AuditEvent,
  CharacterRecord,
  CommunityRecord,
  MemberRecord,
  RelationMap,
  RollRecord,
} from './types.js';
import { refreshCharacterDerived } from './derived.js';
import { completeMemberPlacements } from './hierarchy.js';
import { normalizeEcho } from './echo-effects.js';
import type { CommunityStorePort } from './port.js';
import { redactCharacterForPublic } from './redact.js';
import { DEFAULT_LABEL_GROUPS, migrateCommunityLabels } from './labels.js';
import { fillDemoItemIcons, fillDemoTraits } from './seed.js';
import { fillDemoRelationMap, parseRelationMap } from './relation-map.js';
import { parseDegradeProposals, type DegradeProposal } from './degrade-proposal.js';
import { emptyTableState, parseTableState, type TableState } from './table.js';

/** @deprecated Prefer CommunityStorePort — SQLite is one adapter. */
export type SqliteCommunityStore = CommunityStorePort;

function normalizeCommunity(raw: CommunityRecord): CommunityRecord {
  const myths = (raw.myths ?? []).map((m) => {
    if ('effects' in m && Array.isArray(m.effects)) return m;
    const legacy = m as { title: string; summary?: string };
    return { title: legacy.title, summary: legacy.summary, effects: [] };
  });
  const next = migrateCommunityLabels({
    ...raw,
    myths,
    outsiders: raw.outsiders ?? [],
    placements: raw.placements ?? [],
    hierarchyAxes: raw.hierarchyAxes ?? ['Arms', 'Faith', 'Coin', 'Blood'],
    fortuneMeta: raw.fortuneMeta ?? {},
  });
  delete next.pendingMoves;
  if (!next.factions?.length) delete next.factions;
  return next;
}

function normalizeCharacter(raw: CharacterRecord): CharacterRecord {
  const inv = raw.inventory as CharacterRecord['inventory'] & {
    named?: string[];
  };
  let items = inv?.items;
  if (!items && inv?.named) {
    items = inv.named.map((name) => ({ name }));
  }
  const traits = (raw.traits ?? []).map((t) =>
    typeof t === 'string' ? { name: t } : t,
  );
  const echoes = (raw.echoes ?? []).map((e) => normalizeEcho(e));
  const ch: CharacterRecord = {
    ...raw,
    traits,
    echoes,
    inventory: {
      foodDays: inv?.foodDays ?? 0,
      waterDays: inv?.waterDays ?? 0,
      items: items ?? [],
    },
    echoCapacity: raw.echoCapacity ?? 0,
    echoWeight: raw.echoWeight ?? 0,
    labelIds: raw.labelIds ?? [],
  };
  return fillDemoTraits(fillDemoItemIcons(refreshCharacterDerived(ch)));
}

type RollRow = {
  id: string;
  ts: string;
  character_id: string | null;
  parent_roll_id: string | null;
  data: string;
};

function rollFromRow(row: RollRow): RollRecord {
  return {
    id: row.id,
    ts: row.ts,
    characterId: row.character_id ?? undefined,
    parentRollId: row.parent_roll_id ?? undefined,
    data: JSON.parse(row.data) as Record<string, unknown>,
  };
}

export function openSqliteStore(path: string): CommunityStorePort {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA foreign_keys = ON;');
  migrate(db);
  let open = true;

  return {
    path,
    close: () => {
      if (!open) return;
      open = false;
      db.close();
    },
    getCommunity: () => {
      const row = db.prepare(`SELECT data FROM community WHERE id = 'main'`).get() as
        | { data: string }
        | undefined;
      if (!row) throw new Error('community row missing — run seed/init');
      return normalizeCommunity(JSON.parse(row.data) as CommunityRecord);
    },
    putCommunity: (c) => {
      db.prepare(
        `INSERT INTO community (id, data) VALUES ('main', ?)
         ON CONFLICT(id) DO UPDATE SET data = excluded.data`,
      ).run(JSON.stringify(normalizeCommunity(c)));
    },
    listCharacters: () => {
      const rows = db.prepare(`SELECT data FROM characters ORDER BY name`).all() as {
        data: string;
      }[];
      return rows.map((r) => normalizeCharacter(JSON.parse(r.data) as CharacterRecord));
    },
    getCharacterBySlug: (slug) => {
      const row = db.prepare(`SELECT data FROM characters WHERE slug = ?`).get(slug) as
        | { data: string }
        | undefined;
      return row ? normalizeCharacter(JSON.parse(row.data) as CharacterRecord) : undefined;
    },
    getCharacterById: (id) => {
      const row = db.prepare(`SELECT data FROM characters WHERE id = ?`).get(id) as
        | { data: string }
        | undefined;
      return row ? normalizeCharacter(JSON.parse(row.data) as CharacterRecord) : undefined;
    },
    putCharacter: (c) => {
      const normalized = refreshCharacterDerived({ ...c });
      db.prepare(
        `INSERT INTO characters (id, slug, name, kind, status, data)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           slug = excluded.slug,
           name = excluded.name,
           kind = excluded.kind,
           status = excluded.status,
           data = excluded.data`,
      ).run(
        normalized.id,
        normalized.slug,
        normalized.name,
        normalized.kind,
        normalized.status,
        JSON.stringify(normalized),
      );
    },
    deleteCharacter: (slug) => {
      db.prepare(`DELETE FROM characters WHERE slug = ?`).run(slug);
    },
    listMembers: () => {
      const rows = db
        .prepare(
          `SELECT platform, account_id, display_name, character_id, focused_character_id, role FROM members`,
        )
        .all() as {
        platform: string;
        account_id: string;
        display_name: string | null;
        character_id: string | null;
        focused_character_id: string | null;
        role: string;
      }[];
      return rows.map((r) => ({
        platform: r.platform as MemberRecord['platform'],
        accountId: r.account_id,
        displayName: r.display_name ?? undefined,
        characterId: r.character_id ?? undefined,
        focusedCharacterId: r.focused_character_id ?? undefined,
        role: r.role as MemberRecord['role'],
      }));
    },
    putMember: (m) => {
      db.prepare(
        `INSERT INTO members (platform, account_id, display_name, character_id, focused_character_id, role)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(platform, account_id) DO UPDATE SET
           display_name = excluded.display_name,
           character_id = excluded.character_id,
           focused_character_id = excluded.focused_character_id,
           role = excluded.role`,
      ).run(
        m.platform,
        m.accountId,
        m.displayName ?? null,
        m.characterId ?? null,
        m.focusedCharacterId ?? null,
        m.role,
      );
    },
    appendEvent: (event) => {
      if (event.clientEventId) {
        const existing = db
          .prepare(
            `SELECT id, ts, type, actor, client_event_id, payload FROM events WHERE client_event_id = ?`,
          )
          .get(event.clientEventId) as
          | {
              id: string;
              ts: string;
              type: string;
              actor: string | null;
              client_event_id: string | null;
              payload: string;
            }
          | undefined;
        if (existing) {
          return {
            id: existing.id,
            ts: existing.ts,
            type: existing.type,
            actor: existing.actor ?? undefined,
            clientEventId: existing.client_event_id ?? undefined,
            payload: JSON.parse(existing.payload),
          };
        }
      }
      const full: AuditEvent = {
        id: event.id ?? randomUUID(),
        ts: event.ts ?? new Date().toISOString(),
        type: event.type,
        actor: event.actor,
        clientEventId: event.clientEventId,
        payload: event.payload,
      };
      db.prepare(
        `INSERT INTO events (id, ts, type, actor, client_event_id, payload)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        full.id,
        full.ts,
        full.type,
        full.actor ?? null,
        full.clientEventId ?? null,
        JSON.stringify(full.payload),
      );
      return full;
    },
    listEvents: (type) => {
      const rows = (
        type
          ? db
              .prepare(
                `SELECT id, ts, type, actor, client_event_id, payload FROM events WHERE type = ? ORDER BY rowid`,
              )
              .all(type)
          : db
              .prepare(
                `SELECT id, ts, type, actor, client_event_id, payload FROM events ORDER BY rowid`,
              )
              .all()
      ) as {
        id: string;
        ts: string;
        type: string;
        actor: string | null;
        client_event_id: string | null;
        payload: string;
      }[];
      return rows.map((row) => ({
        id: row.id,
        ts: row.ts,
        type: row.type,
        actor: row.actor ?? undefined,
        clientEventId: row.client_event_id ?? undefined,
        payload: JSON.parse(row.payload) as unknown,
      }));
    },
    hasClientEvent: (clientEventId) => {
      const row = db
        .prepare(`SELECT 1 AS ok FROM events WHERE client_event_id = ?`)
        .get(clientEventId) as { ok: number } | undefined;
      return Boolean(row);
    },
    insertRoll: (roll) => {
      db.prepare(
        `INSERT INTO rolls (id, ts, character_id, parent_roll_id, data)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET data = excluded.data`,
      ).run(
        roll.id,
        roll.ts,
        roll.characterId ?? null,
        roll.parentRollId ?? null,
        JSON.stringify(roll.data),
      );
    },
    getRoll: (id) => {
      const row = db
        .prepare(`SELECT id, ts, character_id, parent_roll_id, data FROM rolls WHERE id = ?`)
        .get(id) as RollRow | undefined;
      return row ? rollFromRow(row) : undefined;
    },
    listRollsForCharacter: (characterId) => {
      const rows = db
        .prepare(
          `SELECT id, ts, character_id, parent_roll_id, data FROM rolls
           WHERE character_id = ? ORDER BY ts, id`,
        )
        .all(characterId) as RollRow[];
      return rows.map(rollFromRow);
    },
    listRollsForPatient: (patientSlug) => {
      const rows = db
        .prepare(
          `SELECT id, ts, character_id, parent_roll_id, data FROM rolls
           WHERE json_extract(data, '$.stabiliseFor') = ?
           ORDER BY ts, id`,
        )
        .all(patientSlug) as RollRow[];
      return rows.map(rollFromRow);
    },
    toPublicSnapshot: () => {
      const community = normalizeCommunity(
        JSON.parse(
          (
            db.prepare(`SELECT data FROM community WHERE id = 'main'`).get() as {
              data: string;
            }
          ).data,
        ) as CommunityRecord,
      );
      // Archive/public only — unfinished drafts stay off the published snapshot.
      // Live campaign-ui must use listCharacters() so /create sheets resolve.
      const characters = (
        db.prepare(`SELECT data FROM characters WHERE status != 'draft' ORDER BY name`).all() as {
          data: string;
        }[]
      ).map((r) =>
        redactCharacterForPublic(normalizeCharacter(JSON.parse(r.data) as CharacterRecord)),
      );
      community.placements = completeMemberPlacements(community, characters);
      // Weather-log fields stay on the live hall; the archive does not carry them.
      delete community.pendingMoves;
      delete community.fortuneMeta;
      delete community.fortunesFoundedAt;
      delete community.notebook;
      const relationMap = readRelationMap(db, community.slug);
      return {
        generatedAt: new Date().toISOString(),
        schemaVersion: SCHEMA_VERSION,
        community,
        characters,
        relationMap,
      };
    },
    getRelationMap: () => {
      let slug = 'aspalath';
      try {
        slug = JSON.parse(
          (db.prepare(`SELECT data FROM community WHERE id = 'main'`).get() as { data: string }).data,
        ).slug;
      } catch {
        /* demo fill */
      }
      return readRelationMap(db, slug);
    },
    putRelationMap: (map: RelationMap) => {
      db.prepare(
        `INSERT INTO meta (key, value) VALUES ('relation_map', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      ).run(JSON.stringify(map));
    },
    getTableState: () => readTableState(db),
    putTableState: (state: TableState) => {
      db.prepare(
        `INSERT INTO meta (key, value) VALUES ('table_state', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      ).run(JSON.stringify(state));
    },
    getDegradeProposal: (slug) => readDegradeProposals(db)[slug],
    putDegradeProposal: (slug, proposal) => {
      const all = readDegradeProposals(db);
      if (proposal == null) delete all[slug];
      else all[slug] = { ...proposal, slug };
      writeMeta(db, 'degrade_proposals', JSON.stringify(all));
    },
  };
}

function writeMeta(db: DatabaseSync, key: string, value: string): void {
  db.prepare(
    `INSERT INTO meta (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, value);
}

function readDegradeProposals(db: DatabaseSync): Record<string, DegradeProposal> {
  const row = db.prepare(`SELECT value FROM meta WHERE key = 'degrade_proposals'`).get() as
    | { value: string }
    | undefined;
  if (!row) return {};
  try {
    return parseDegradeProposals(JSON.parse(row.value));
  } catch {
    return {};
  }
}

function readTableState(db: DatabaseSync): TableState {
  const row = db.prepare(`SELECT value FROM meta WHERE key = 'table_state'`).get() as
    | { value: string }
    | undefined;
  if (!row) return emptyTableState();
  try {
    return parseTableState(JSON.parse(row.value));
  } catch {
    return emptyTableState();
  }
}

function readRelationMap(db: DatabaseSync, slug: string): RelationMap | undefined {
  const row = db.prepare(`SELECT value FROM meta WHERE key = 'relation_map'`).get() as
    | { value: string }
    | undefined;
  const parsed = row ? parseRelationMap(JSON.parse(row.value)) : undefined;
  return fillDemoRelationMap(parsed ?? undefined, slug);
}

function migrate(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)`);
  const row = db.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`).get() as
    | { value: string }
    | undefined;
  let current = row ? Number(row.value) : 0;
  for (const m of MIGRATIONS) {
    if (m.version <= current) continue;
    db.exec('BEGIN');
    try {
      db.exec(m.sql);
      db.prepare(
        `INSERT INTO meta (key, value) VALUES ('schema_version', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      ).run(String(m.version));
      db.exec('COMMIT');
      current = m.version;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  if (current < SCHEMA_VERSION) {
    throw new Error(`store migration incomplete: ${current} < ${SCHEMA_VERSION}`);
  }
}

export function emptyCommunity(slug: string, name: string): CommunityRecord {
  return {
    slug,
    name,
    fortunes: {
      vitality: 2,
      cohesion: 2,
      surplus: 2,
      standing: 2,
      tradition: 2,
    },
    myths: [],
    hierarchyAxes: ['Arms', 'Faith', 'Coin', 'Blood'],
    ruler: null,
    placements: [],
    outsiders: [],
    labelGroups: DEFAULT_LABEL_GROUPS.map((g) => ({ ...g })),
    labels: [],
  };
}
