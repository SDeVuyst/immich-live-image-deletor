import "dotenv/config";
import { Command } from "commander";
import { createImmichClient } from "./immich.js";

const program = new Command();

program
  .name("immich-live-image-deletor")
  .description("Deletes the video component of Immich Live Photos via the Immich API.")
  .option("--dry-run", "Do not delete, only print actions", false)
  .option("--execute", "Actually perform deletions", false)
  .option("--album-id <uuid>", "Only process assets in this album (UUID)")
  .option("--page-size <n>", "Page size (1..1000)", (v) => Number(v))
  .option("--force", "Force delete even if in use (overrides IMMICH_FORCE_DELETE)", false)
  .option("--unlink-only", "Only unlink still images (no deletions)", false)
  .option("--unlink-still", "After deleting video, set still livePhotoVideoId=null (overrides IMMICH_UNLINK_STILL)")
  .option("--no-unlink-still", "Do not unlink still image (overrides IMMICH_UNLINK_STILL)")
  .parse(process.argv);

const opts = program.opts();

if (opts.execute && opts.dryRun) {
  console.error("Choose either --dry-run or --execute (not both).");
  process.exit(2);
}

const serverUrl = process.env.IMMICH_SERVER_URL;
const apiKey = process.env.IMMICH_API_KEY;
const envDryRun = String(process.env.IMMICH_DRY_RUN || "true").toLowerCase() === "true";
const envForce = String(process.env.IMMICH_FORCE_DELETE || "false").toLowerCase() === "true";
const envUnlink = String(process.env.IMMICH_UNLINK_STILL || "true").toLowerCase() === "true";
const pageSize = Number.isFinite(opts.pageSize) ? opts.pageSize : Number(process.env.IMMICH_PAGE_SIZE || 1000);
const force = Boolean(opts.force || envForce);
const dryRun = opts.execute ? false : opts.dryRun ? true : envDryRun;
const unlinkStill = opts.unlinkStill === true ? true : opts.unlinkStill === false ? false : envUnlink;
const unlinkOnly = Boolean(opts.unlinkOnly);

if (!Number.isFinite(pageSize) || pageSize < 1 || pageSize > 1000) {
  console.error("Invalid page size. Must be a number between 1 and 1000.");
  process.exit(2);
}

const immich = createImmichClient({ serverUrl, apiKey });

const BATCH_SIZE = 200;

const run = async () => {
  const mode = dryRun ? "DRY RUN" : "EXECUTE";
  console.log(`Mode: ${mode}`);

  const pairs = await collectLivePhotoVideoPairs({
    immich,
    albumId: opts.albumId,
    pageSize
  });

  if (pairs.length === 0) {
    console.log("No Live Photo video assets found to delete.");
    return;
  }

  console.log(`Found ${pairs.length} Live Photo video asset(s) to delete.`);

  if (dryRun) {
    const base = toImmichWebBase(serverUrl);
    for (const p of pairs) {
      const stillUrl = base ? `${base}/photos/${p.stillId}` : `(set IMMICH_SERVER_URL)/photos/${p.stillId}`;
      const videoUrl = base ? `${base}/photos/${p.videoId}` : `(set IMMICH_SERVER_URL)/photos/${p.videoId}`;
      console.log(`[dry-run] still=${p.stillId} ${stillUrl}`);
      console.log(`[dry-run] video=${p.videoId} ${videoUrl}`);
      if (unlinkOnly || unlinkStill) console.log(`[dry-run] would unlink still=${p.stillId} (set livePhotoVideoId=null)`);
    }
    return;
  }

  if (!unlinkOnly) {
    let deleted = 0;
    const videoIds = pairs.map((p) => p.videoId);
    for (let i = 0; i < videoIds.length; i += BATCH_SIZE) {
      const batch = videoIds.slice(i, i + BATCH_SIZE);
      await immich.deleteAssets({ ids: batch, force });
      deleted += batch.length;
      console.log(`Deleted ${deleted}/${videoIds.length} video asset(s)...`);
    }
  }

  if (unlinkOnly || unlinkStill) {
    let unlinked = 0;
    for (const p of pairs) {
      await immich.updateAsset(p.stillId, { livePhotoVideoId: null });
      unlinked += 1;
      if (unlinked % 50 === 0 || unlinked === pairs.length) {
        console.log(`Unlinked ${unlinked}/${pairs.length} still image(s)...`);
      }
    }
  }

  console.log("Done.");
};

await run().catch((err) => {
  console.error(err?.stack || String(err));
  process.exit(1);
});

async function collectLivePhotoVideoPairs({ immich, albumId, pageSize }) {
  const pairs = new Map(); // videoId -> stillId
  let page = 1;
  let totalSeen = 0;

  while (true) {
    const body = {
      page,
      size: pageSize,
      isMotion: true,
      type: "IMAGE",
      withDeleted: false
    };

    if (albumId) body.albumIds = [albumId];

    const res = await immich.searchAssets(body);
    const items = res?.assets?.items ?? [];
    const total = res?.assets?.total ?? null;

    for (const asset of items) {
      const stillId = asset?.id;
      const liveVideoId = asset?.livePhotoVideoId;
      if (typeof stillId === "string" && typeof liveVideoId === "string" && liveVideoId.length > 0) {
        // Some libraries can contain duplicates; keep the first still id we saw for a video id.
        if (!pairs.has(liveVideoId)) pairs.set(liveVideoId, stillId);
      }
    }

    totalSeen += items.length;
    console.log(`Scanned page ${page} (${items.length} asset(s)); found ${pairs.size} video id(s) so far.`);

    if (items.length === 0) break;
    if (typeof total === "number" && totalSeen >= total) break;

    page += 1;
  }

  return Array.from(pairs.entries()).map(([videoId, stillId]) => ({ videoId, stillId }));
}

function toImmichWebBase(serverUrl) {
  const raw = String(serverUrl || "").trim();
  if (!raw) return "";
  const noTrailing = raw.replace(/\/+$/, "");
  return noTrailing.endsWith("/api") ? noTrailing.slice(0, -4) : noTrailing;
}

