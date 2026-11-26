import { unlink } from "node:fs/promises";
import { sql } from "./db";
import { getConnection } from "./connections";
import { demoUpload } from "./platforms/demo";
import { uploadToYouTube } from "./platforms/youtube";
import { uploadToFacebook } from "./platforms/facebook";
import { uploadToTikTok } from "./platforms/tiktok";
import type {
  TargetPlatform,
  UploadPublic,
  UploadStatus,
  UploadTargetPublic,
} from "./types";
import { targetToConnectionPlatform } from "./types";

type UploadRow = {
  id: string;
  owner_sub: string;
  title: string;
  description: string;
  tags: string[] | string;
  scheduled_at: string | null;
  video_name: string;
  video_size: string | number;
  created_at: string;
};

type TargetRow = {
  id: string;
  upload_id: string;
  platform: TargetPlatform;
  status: UploadStatus;
  error_message: string | null;
  external_id: string | null;
  external_url: string | null;
  updated_at: string;
};

function parseTags(tags: string[] | string): string[] {
  if (Array.isArray(tags)) return tags;
  if (typeof tags === "string") {
    try {
      const parsed = JSON.parse(tags);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      return tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function mapTarget(row: TargetRow): UploadTargetPublic {
  return {
    id: row.id,
    platform: row.platform,
    status: row.status,
    errorMessage: row.error_message,
    externalId: row.external_id,
    externalUrl: row.external_url,
    updatedAt: row.updated_at,
  };
}

export async function createUpload(opts: {
  ownerSub: string;
  title: string;
  description: string;
  tags: string[];
  scheduledAt: Date | null;
  videoName: string;
  videoSize: number;
  targets: TargetPlatform[];
}): Promise<string> {
  const id = crypto.randomUUID();
  await sql(
    `insert into uploads (
       id, owner_sub, title, description, tags, scheduled_at, video_name, video_size
     ) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      id,
      opts.ownerSub,
      opts.title,
      opts.description,
      opts.tags,
      opts.scheduledAt,
      opts.videoName,
      opts.videoSize,
    ],
  );
  for (const platform of opts.targets) {
    await sql(
      `insert into upload_targets (id, upload_id, platform, status)
       values ($1,$2,$3,'pending')`,
      [crypto.randomUUID(), id, platform],
    );
  }
  return id;
}

export async function getUpload(
  ownerSub: string,
  uploadId: string,
): Promise<UploadPublic | null> {
  const uploads = await sql<UploadRow>(
    `select * from uploads where id = $1 and owner_sub = $2`,
    [uploadId, ownerSub],
  );
  const upload = uploads[0];
  if (!upload) return null;
  const targets = await sql<TargetRow>(
    `select * from upload_targets where upload_id = $1 order by platform`,
    [uploadId],
  );
  return {
    id: upload.id,
    title: upload.title,
    description: upload.description,
    tags: parseTags(upload.tags),
    scheduledAt: upload.scheduled_at,
    videoName: upload.video_name,
    videoSize: Number(upload.video_size) || 0,
    createdAt: upload.created_at,
    targets: targets.map(mapTarget),
  };
}

export async function listUploads(ownerSub: string): Promise<UploadPublic[]> {
  const uploads = await sql<UploadRow>(
    `select * from uploads where owner_sub = $1 order by created_at desc limit 30`,
    [ownerSub],
  );
  const result: UploadPublic[] = [];
  for (const upload of uploads) {
    const targets = await sql<TargetRow>(
      `select * from upload_targets where upload_id = $1 order by platform`,
      [upload.id],
    );
    result.push({
      id: upload.id,
      title: upload.title,
      description: upload.description,
      tags: parseTags(upload.tags),
      scheduledAt: upload.scheduled_at,
      videoName: upload.video_name,
      videoSize: Number(upload.video_size) || 0,
      createdAt: upload.created_at,
      targets: targets.map(mapTarget),
    });
  }
  return result;
}

async function setTargetStatus(
  targetId: string,
  status: UploadStatus,
  extra?: {
    errorMessage?: string | null;
    externalId?: string | null;
    externalUrl?: string | null;
  },
): Promise<void> {
  await sql(
    `update upload_targets
     set status = $2,
         error_message = $3,
         external_id = coalesce($4, external_id),
         external_url = coalesce($5, external_url),
         updated_at = now()
     where id = $1`,
    [
      targetId,
      status,
      extra?.errorMessage ?? null,
      extra?.externalId ?? null,
      extra?.externalUrl ?? null,
    ],
  );
}

export async function processUploadTargets(opts: {
  ownerSub: string;
  uploadId: string;
  filePath: string;
}): Promise<void> {
  const upload = await getUpload(opts.ownerSub, opts.uploadId);
  if (!upload) return;

  try {
    for (const target of upload.targets) {
      await setTargetStatus(target.id, "uploading");
      try {
        const connPlatform = targetToConnectionPlatform(target.platform);
        const conn = await getConnection(opts.ownerSub, connPlatform);
        if (!conn) {
          throw new Error(`${connPlatform} is not connected`);
        }

        let result: { externalId: string; externalUrl: string };
        if (conn.demo) {
          result = await demoUpload(target.platform, upload.title);
        } else if (target.platform === "youtube") {
          result = await uploadToYouTube({
            accessToken: conn.access_token,
            refreshToken: conn.refresh_token,
            title: upload.title,
            description: upload.description,
            tags: upload.tags,
            filePath: opts.filePath,
            scheduledAt: upload.scheduledAt
              ? new Date(upload.scheduledAt)
              : null,
          });
        } else if (
          target.platform === "facebook_feed" ||
          target.platform === "facebook_reels"
        ) {
          const meta = conn.meta || {};
          result = await uploadToFacebook({
            accessToken: conn.access_token,
            pageId: String(meta.pageId || conn.account_id),
            igBusinessId: meta.igBusinessId
              ? String(meta.igBusinessId)
              : null,
            target: target.platform,
            title: upload.title,
            description: upload.description,
            filePath: opts.filePath,
            fileName: upload.videoName,
          });
        } else {
          result = await uploadToTikTok({
            accessToken: conn.access_token,
            title: upload.title,
            filePath: opts.filePath,
          });
        }

        await setTargetStatus(target.id, "success", {
          externalId: result.externalId,
          externalUrl: result.externalUrl || null,
          errorMessage: null,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Upload failed unexpectedly";
        await setTargetStatus(target.id, "failed", { errorMessage: message });
      }
    }
  } finally {
    await unlink(opts.filePath).catch(() => undefined);
  }
}
