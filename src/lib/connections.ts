import { sql } from "./db";
import { platformConfigured } from "./config";
import type { ConnectionPublic, ConnectionRow, PlatformId } from "./types";

function parseMeta(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (typeof raw === "object") return raw as Record<string, unknown>;
  return {};
}

export async function listConnections(
  ownerSub: string,
): Promise<ConnectionPublic[]> {
  const rows = await sql<ConnectionRow>(
    `select id, owner_sub, platform, account_name, account_id, access_token,
            refresh_token, token_expires_at, meta, demo, connected_at
     from connections where owner_sub = $1`,
    [ownerSub],
  );
  const byPlatform = new Map(rows.map((r) => [r.platform, r]));
  const platforms: PlatformId[] = ["youtube", "facebook", "tiktok"];
  return platforms.map((platform) => {
    const row = byPlatform.get(platform);
    return {
      platform,
      connected: Boolean(row),
      demo: row?.demo ?? false,
      accountName: row?.account_name ?? "",
      accountId: row?.account_id ?? "",
      connectedAt: row?.connected_at ?? null,
      configured: platformConfigured(platform),
    };
  });
}

export async function getConnection(
  ownerSub: string,
  platform: PlatformId,
): Promise<ConnectionRow | null> {
  const rows = await sql<ConnectionRow>(
    `select id, owner_sub, platform, account_name, account_id, access_token,
            refresh_token, token_expires_at, meta, demo, connected_at
     from connections where owner_sub = $1 and platform = $2`,
    [ownerSub, platform],
  );
  const row = rows[0];
  if (!row) return null;
  return { ...row, meta: parseMeta(row.meta) };
}

export async function upsertConnection(opts: {
  ownerSub: string;
  platform: PlatformId;
  accountName: string;
  accountId: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: Date | null;
  meta?: Record<string, unknown>;
  demo: boolean;
}): Promise<void> {
  const id = crypto.randomUUID();
  await sql(
    `insert into connections (
       id, owner_sub, platform, account_name, account_id, access_token,
       refresh_token, token_expires_at, meta, demo, connected_at
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,now())
     on conflict (owner_sub, platform) do update set
       account_name = excluded.account_name,
       account_id = excluded.account_id,
       access_token = excluded.access_token,
       refresh_token = excluded.refresh_token,
       token_expires_at = excluded.token_expires_at,
       meta = excluded.meta,
       demo = excluded.demo,
       connected_at = now()`,
    [
      id,
      opts.ownerSub,
      opts.platform,
      opts.accountName,
      opts.accountId,
      opts.accessToken,
      opts.refreshToken,
      opts.expiresAt,
      JSON.stringify(opts.meta || {}),
      opts.demo,
    ],
  );
}

export async function deleteConnection(
  ownerSub: string,
  platform: PlatformId,
): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `delete from connections where owner_sub = $1 and platform = $2 returning id`,
    [ownerSub, platform],
  );
  return rows.length > 0;
}
