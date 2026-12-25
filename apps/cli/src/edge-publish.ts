import {
  pictureFilesFromSnapshot,
  portraitFilesFromSnapshot,
  putAvatarsToEdge,
  putPicturesToEdge,
  putSnapshotToEdge,
  registerEdgeCampaign,
  setEdgeOrigin,
} from '@kodranni/publish';
import {
  campaignAvatarsDir,
  campaignItemsDir,
  ensureEdgeDeviceKey,
  openSqliteStore,
  type CampaignConfig,
} from '@kodranni/store';

function resolveEdgeUrl(cfg: CampaignConfig): string | undefined {
  const raw = cfg.edgeUrl ?? process.env.KODRANNI_EDGE_URL?.trim();
  return raw ? raw.replace(/\/$/, '') : undefined;
}

/** URL the ST machine must be able to resolve (usually workers.dev). */
function resolveEdgeControlUrl(cfg: CampaignConfig): string | undefined {
  const raw =
    cfg.edgeControlUrl ??
    process.env.KODRANNI_EDGE_CONTROL_URL?.trim() ??
    resolveEdgeUrl(cfg);
  return raw ? raw.replace(/\/$/, '') : undefined;
}

export async function publishSnapshotToEdge(slug: string, cfg: CampaignConfig): Promise<void> {
  const edgeUrl = resolveEdgeControlUrl(cfg);
  if (!edgeUrl) {
    console.log('  edge: skipped (no edge_url / KODRANNI_EDGE_URL)');
    return;
  }
  const key = ensureEdgeDeviceKey();
  const store = openSqliteStore(cfg.storePath);
  try {
    const snap = store.toPublicSnapshot();
    const registered = await registerEdgeCampaign({ edgeUrl, campaignId: slug, deviceKey: key });
    if (registered.hostname === 'failed') {
      const why = registered.detail ? ` (${registered.detail})` : '';
      console.error(`  edge: public name was not attached${why}`);
    }
    await putSnapshotToEdge({ edgeUrl, campaignId: slug, deviceKey: key, snapshot: snap });
    console.log(`  edge: snapshot published (${edgeUrl})`);
    try {
      const files = portraitFilesFromSnapshot(campaignAvatarsDir(slug), snap);
      await putAvatarsToEdge({ edgeUrl, campaignId: slug, deviceKey: key, files });
      console.log(`  edge: ${files.length} portraits`);
    } catch (e) {
      console.error(`  edge: portraits ${e instanceof Error ? e.message : e}`);
    }
    try {
      const pictures = pictureFilesFromSnapshot(campaignItemsDir(slug), snap);
      await putPicturesToEdge({ edgeUrl, campaignId: slug, deviceKey: key, files: pictures });
      console.log(`  edge: ${pictures.length} pictures`);
    } catch (e) {
      console.error(`  edge: pictures ${e instanceof Error ? e.message : e}`);
    }
  } finally {
    store.close();
  }
}

export async function clearEdgeOrigin(slug: string, cfg: CampaignConfig): Promise<void> {
  const edgeUrl = resolveEdgeControlUrl(cfg);
  if (!edgeUrl) return;
  await setEdgeOrigin({
    edgeUrl,
    campaignId: slug,
    deviceKey: ensureEdgeDeviceKey(),
    origin: null,
  });
  console.log('  edge: origin cleared');
}

export async function publishEdgeArchive(
  slug: string,
  cfg: CampaignConfig,
  localUrl?: string,
): Promise<void> {
  await publishSnapshotToEdge(slug, cfg);
  void localUrl;
  await clearEdgeOrigin(slug, cfg);
}
