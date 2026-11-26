import { readFile } from "node:fs/promises";
import { appBaseUrl, tiktokConfigured } from "../config";

const TIKTOK_AUTH = "https://www.tiktok.com/v2/auth/authorize/";
const TIKTOK_API = "https://open.tiktokapis.com";

export function tiktokAuthUrl(request: Request, state: string): string {
  if (!tiktokConfigured()) {
    throw new Error("TikTok OAuth is not configured");
  }
  const redirectUri = `${appBaseUrl(request)}/api/oauth/tiktok/callback`;
  const params = new URLSearchParams({
    client_key: process.env.TIKTOK_CLIENT_KEY!,
    response_type: "code",
    scope: "user.info.basic,video.upload,video.publish",
    redirect_uri: redirectUri,
    state,
  });
  return `${TIKTOK_AUTH}?${params}`;
}

export async function exchangeTikTokCode(
  request: Request,
  code: string,
): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresAt: Date | null;
  accountId: string;
  accountName: string;
}> {
  if (!tiktokConfigured()) {
    throw new Error("TikTok OAuth is not configured");
  }
  const redirectUri = `${appBaseUrl(request)}/api/oauth/tiktok/callback`;
  const res = await fetch(`${TIKTOK_API}/v2/oauth/token/`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_key: process.env.TIKTOK_CLIENT_KEY!,
      client_secret: process.env.TIKTOK_CLIENT_SECRET!,
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    }),
  });
  const json = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    open_id?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description ||
        json.error ||
        `TikTok token exchange failed (${res.status})`,
    );
  }

  let accountName = "TikTok account";
  try {
    const userRes = await fetch(
      `${TIKTOK_API}/v2/user/info/?fields=display_name,open_id`,
      {
        headers: { Authorization: `Bearer ${json.access_token}` },
      },
    );
    if (userRes.ok) {
      const userJson = (await userRes.json()) as {
        data?: { user?: { display_name?: string; open_id?: string } };
      };
      accountName = userJson.data?.user?.display_name || accountName;
    }
  } catch {
    // non-fatal
  }

  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token || "",
    expiresAt: json.expires_in
      ? new Date(Date.now() + json.expires_in * 1000)
      : null,
    accountId: json.open_id || "unknown",
    accountName,
  };
}

export async function uploadToTikTok(opts: {
  accessToken: string;
  title: string;
  filePath: string;
}): Promise<{ externalId: string; externalUrl: string }> {
  if (!tiktokConfigured()) {
    throw new Error("TikTok OAuth is not configured");
  }
  const buf = await readFile(opts.filePath);
  const initRes = await fetch(`${TIKTOK_API}/v2/post/publish/video/init/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${opts.accessToken}`,
      "content-type": "application/json; charset=UTF-8",
    },
    body: JSON.stringify({
      post_info: {
        title: opts.title.slice(0, 150),
        privacy_level: "SELF_ONLY",
        disable_duet: false,
        disable_comment: false,
        disable_stitch: false,
      },
      source_info: {
        source: "FILE_UPLOAD",
        video_size: buf.byteLength,
        chunk_size: buf.byteLength,
        total_chunk_count: 1,
      },
    }),
  });
  const initJson = (await initRes.json()) as {
    data?: { publish_id?: string; upload_url?: string };
    error?: { code?: string; message?: string };
  };
  if (!initRes.ok || !initJson.data?.upload_url || !initJson.data.publish_id) {
    throw new Error(
      initJson.error?.message ||
        "TikTok publish init failed. Content Posting API access and app review are required for public posts.",
    );
  }

  const uploadRes = await fetch(initJson.data.upload_url, {
    method: "PUT",
    headers: {
      "Content-Type": "video/mp4",
      "Content-Length": String(buf.byteLength),
      "Content-Range": `bytes 0-${buf.byteLength - 1}/${buf.byteLength}`,
    },
    body: buf,
  });
  if (!uploadRes.ok) {
    throw new Error(`TikTok video upload failed (${uploadRes.status})`);
  }

  return {
    externalId: initJson.data.publish_id,
    externalUrl: "",
  };
}
