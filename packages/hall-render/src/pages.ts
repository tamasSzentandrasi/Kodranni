import { fillDemoItemIcons } from '@kodranni/store/demo-icons';
import { fillDemoRelationMap } from '@kodranni/store/relation-map';
import { hierarchyInner, mapChrome, overviewInner } from './hall.js';
import { mapInner } from './map.js';
import { hallViewFromSnapshot, parseSnapshot } from './format.js';
import { layoutDocument } from './layout.js';
import { sessionBetweenHtml } from './session.js';
import { findCharacter, rosterInner } from './roster.js';
import { sheetEchoesInner, sheetInner, sheetInventoryInner } from './sheet.js';

type ArchiveRoute =
  | { kind: 'overview' }
  | { kind: 'hierarchy' }
  | { kind: 'map'; person?: string }
  | { kind: 'roster'; page?: number; selected?: string }
  | { kind: 'sheet'; slug: string; tab: 'core' | 'echoes' | 'inventory' }
  | { kind: 'session' }
  | { kind: 'notfound' };

export function archiveRoute(pathname: string, search: URLSearchParams): ArchiveRoute {
  const p = pathname.endsWith('/') && pathname.length > 1 ? pathname.slice(0, -1) : pathname;
  if (p === '/community/hierarchy') return { kind: 'hierarchy' };
  if (p === '/character-map') return { kind: 'map', person: search.get('person') ?? undefined };
  if (p === '' || p === '/' || p === '/community') return { kind: 'overview' };
  if (p === '/session') return { kind: 'session' };
  if (p === '/characters') {
    const page = Number(search.get('p') || '1');
    return { kind: 'roster', page, selected: search.get('sel') ?? undefined };
  }
  const sheet = /^\/characters\/([^/]+)(?:\/(echoes|inventory|burden|draft))?$/.exec(p);
  if (sheet) {
    const tab =
      sheet[2] === 'echoes' ? 'echoes' : sheet[2] === 'inventory' ? 'inventory' : 'core';
    return { kind: 'sheet', slug: decodeURIComponent(sheet[1]!), tab };
  }
  return { kind: 'notfound' };
}

export function renderArchivePage(
  snapshotJson: string,
  pathname: string,
  search: URLSearchParams,
): { status: number; html: string } | null {
  const raw = parseSnapshot(snapshotJson);
  if (!raw) return null;
  const snap = {
    ...raw,
    relationMap: fillDemoRelationMap(raw.relationMap, raw.community.slug),
    characters: raw.characters.map(fillDemoItemIcons),
  };
  const view = hallViewFromSnapshot(snap);
  const route = archiveRoute(pathname, search);
  const name = snap.community.name;
  const generatedAt = snap.generatedAt;
  if (route.kind === 'overview') {
    return {
      status: 200,
      html: layoutDocument({
        title: 'Overview',
        communityName: name,
        generatedAt,
        primary: 'overview',
        sourceLabel: 'archive',
        body: overviewInner(view),
      }),
    };
  }
  if (route.kind === 'hierarchy') {
    return {
      status: 200,
      html: layoutDocument({
        title: 'Hierarchy',
        communityName: name,
        generatedAt,
        primary: 'hierarchy',
        sourceLabel: 'archive',
        body: hierarchyInner(view),
      }),
    };
  }
  if (route.kind === 'map') {
    return {
      status: 200,
      html: layoutDocument({
        title: 'Character map',
        communityName: name,
        generatedAt,
        primary: 'map',
        sourceLabel: 'archive',
        body:
          mapChrome(view.community) +
          mapInner(snap.relationMap, {
            person: route.person,
            meta: {
              campaign: name,
              groups: view.community.labelGroups ?? [],
              labels: view.community.labels ?? [],
              roster: view.characters.map((ch) => ({
                slug: ch.slug,
                labelIds: ch.labelIds ?? [],
                status: ch.status,
              })),
            },
          }),
        extraScripts: '<script src="/map-client.js" defer></script>',
      }),
    };
  }
  if (route.kind === 'roster') {
    return {
      status: 200,
      html: layoutDocument({
        title: 'Characters',
        communityName: name,
        generatedAt,
        primary: 'characters',
        sourceLabel: 'archive',
        body: rosterInner(view, { page: route.page, selected: route.selected }),
      }),
    };
  }
  if (route.kind === 'session') {
    return {
      status: 200,
      html: layoutDocument({
        title: 'Session',
        communityName: name,
        generatedAt,
        primary: 'session',
        sourceLabel: 'archive',
        body: sessionBetweenHtml(),
      }),
    };
  }
  if (route.kind === 'sheet') {
    const ch = findCharacter(view, route.slug);
    if (!ch) return { status: 404, html: 'Character not found' };
    const body =
      route.tab === 'echoes'
        ? sheetEchoesInner(ch)
        : route.tab === 'inventory'
          ? sheetInventoryInner(ch)
          : sheetInner(ch, name);
    return {
      status: 200,
      html: layoutDocument({
        title: ch.name,
        communityName: name,
        generatedAt,
        primary: 'characters',
        sourceLabel: 'archive',
        body,
      }),
    };
  }
  return null;
}
