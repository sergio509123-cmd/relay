import { readFile } from "node:fs/promises";
import { appBaseUrl, facebookConfigured } from "../config";
import type { TargetPlatform } from "../types";

const GRAPH = "https://graph.facebook.com/v21.0";

export function facebookAuthUrl(request: Request, state: string): string {
  if (!facebookConfigured()) {
    throw new Error("Facebook OAuth is not configured");
  }
  const redirectUri = `${appBaseUrl(request)}/api/oauth/facebook/callback`;
  const params = new URLSearchParams({
    client_id: process.env.FACEBOOK_APP_ID!,
    redirect_uri: redirectUri,
    state,
    scope: [
      "pages_show_list",
      "pages_read_engagement",
      "pages_manage_posts",
      "pages_manage_engagement",
      "publish_video",
      "instagram_basic",
      "instagram_content_publish",
      "business_management",
    ].join(","),
  });
  return `https://www.facebook.com/v21.0/dialog/oauth?${params}`;
}

export async function exchangeFacebookCode(
  request: Request,
  code: string,
): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresAt: Date | null;
  accountId: string;
  accountName: string;
  meta: Record<string, unknown>;
}> {
  if (!facebookConfigured()) {
    throw new Error("Facebook OAuth is not configured");
  }
  const redirectUri = `${appBaseUrl(request)}/api/oauth/facebook/callback`;
  const tokenUrl = new URL(`${GRAPH}/oauth/access_token`);
  tokenUrl.searchParams.set("client_id", process.env.FACEBOOK_APP_ID!);
  tokenUrl.searchParams.set(
    "client_secret",
    process.env.FACEBOOK_APP_SECRET!,
  );
  tokenUrl.searchParams.set("redirect_uri", redirectUri);
  tokenUrl.searchParams.set("code", code);
  const tokenRes = await fetch(tokenUrl);
  if (!tokenRes.ok) {
    throw new Error(`Facebook token exchange failed (${tokenRes.status})`);
  }
  const tokenJson = (await tokenRes.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  const userToken = tokenJson.access_token;
  if (!userToken) throw new Error("Facebook did not return an access token");

  const pagesRes = await fetch(
    `${GRAPH}/me/accounts?fields=id,name,access_token,instagram_business_account&access_token=${encodeURIComponent(userToken)}`,
  );
  if (!pagesRes.ok) {
    throw new Error(`Facebook pages lookup failed (${pagesRes.status})`);
  }
  const pagesJson = (await pagesRes.json()) as {
    data?: Array<{
      id: string;
      name: string;
      access_token: string;
      instagram_business_account?: { id: string };
    }>;
  };
  const page = pagesJson.data?.[0];
  if (!page) {
    throw new Error(
      "No Facebook Page found. Create a Page and grant page permissions.",
    );
  }

  return {
    accessToken: page.access_token,
    refreshToken: "",
    expiresAt: tokenJson.expires_in
      ? new Date(Date.now() + tokenJson.expires_in * 1000)
      : null,
    accountId: page.id,
    accountName: page.name,
    meta: {
      userToken,
      pageId: page.id,
      igBusinessId: page.instagram_business_account?.id || null,
    },
  };
}

export async function uploadToFacebook(opts: {
  accessToken: string;
  pageId: string;
  igBusinessId: string | null;
  target: Extract<TargetPlatform, "facebook_feed" | "facebook_reels">;
  title: string;
  description: string;
  filePath: string;
  fileName: string;
}): Promise<{ externalId: string; externalUrl: string }> {
  if (!facebookConfigured()) {
    throw new Error("Facebook OAuth is not configured");
  }
  const description =
    opts.description?.trim() || opts.title || "Uploaded with Ripple";

  if (opts.target === "facebook_reels" && opts.igBusinessId) {
    return uploadInstagramReel({
      accessToken: opts.accessToken,
      igUserId: opts.igBusinessId,
      caption: description,
      filePath: opts.filePath,
    });
  }

  if (opts.target === "facebook_reels") {
    return uploadFacebookReel({
      accessToken: opts.accessToken,
      pageId: opts.pageId,
      description,
      filePath: opts.filePath,
      fileName: opts.fileName,
    });
  }

  const form = new FormData();
  const buf = await readFile(opts.filePath);
  form.append(
    "source",
    new Blob([buf], { type: "video/mp4" }),
    opts.fileName || "video.mp4",
  );
  form.append("description", description);
  form.append("title", opts.title.slice(0, 255));
  form.append("published", "true");
  form.append("access_token", opts.accessToken);

  const res = await fetch(`${GRAPH}/${opts.pageId}/videos`, {
    method: "POST",
    body: form,
  });
  const json = (await res.json()) as { id?: string; error?: { message?: string } };
  if (!res.ok || !json.id) {
    throw new Error(json.error?.message || `Facebook Feed upload failed (${res.status})`);
  }
  return {
    externalId: json.id,
    externalUrl: `https://www.facebook.com/${json.id}`,
  };
}

async function uploadFacebookReel(opts: {
  accessToken: string;
  pageId: string;
  description: string;
  filePath: string;
  fileName: string;
}): Promise<{ externalId: string; externalUrl: string }> {
  const startRes = await fetch(
    `${GRAPH}/${opts.pageId}/video_reels?access_token=${encodeURIComponent(opts.accessToken)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ upload_phase: "start" }),
    },
  );
  const startJson = (await startRes.json()) as {
    video_id?: string;
    upload_url?: string;
    error?: { message?: string };
  };
  if (!startRes.ok || !startJson.video_id || !startJson.upload_url) {
    throw new Error(
      startJson.error?.message ||
        "Facebook Reels start phase failed. Ensure the app has video_reels permission.",
    );
  }

  const buf = await readFile(opts.filePath);
  const uploadRes = await fetch(startJson.upload_url, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${opts.accessToken}`,
      offset: "0",
      file_size: String(buf.byteLength),
    },
    body: buf,
  });
  if (!uploadRes.ok) {
    throw new Error(`Facebook Reels binary upload failed (${uploadRes.status})`);
  }

  const finishRes = await fetch(
    `${GRAPH}/${opts.pageId}/video_reels?access_token=${encodeURIComponent(opts.accessToken)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        upload_phase: "finish",
        video_id: startJson.video_id,
        video_state: "PUBLISHED",
        description: opts.description,
      }),
    },
  );
  const finishJson = (await finishRes.json()) as {
    success?: boolean;
    error?: { message?: string };
  };
  if (!finishRes.ok || finishJson.success === false) {
    throw new Error(
      finishJson.error?.message || "Facebook Reels finish phase failed",
    );
  }
  return {
    externalId: startJson.video_id,
    externalUrl: `https://www.facebook.com/reel/${startJson.video_id}`,
  };
}

async function uploadInstagramReel(opts: {
  accessToken: string;
  igUserId: string;
  caption: string;
  filePath: string;
}): Promise<{ externalId: string; externalUrl: string }> {
  // Instagram Graph API requires a publicly reachable video URL for container creation.
  // Without a public CDN in this app, fall back with a clear error for real mode.
  void opts.filePath;
  throw new Error(
    "Instagram Reels needs a publicly reachable video URL (Graph API). Connect a CDN or host the file publicly, or use Facebook Reels on the Page.",
  );
}
