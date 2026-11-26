import { google } from "googleapis";
import { createReadStream } from "node:fs";
import { appBaseUrl, youtubeConfigured } from "../config";

export function youtubeOAuthClient(request: Request) {
  if (!youtubeConfigured()) {
    throw new Error("YouTube OAuth is not configured");
  }
  const redirectUri = `${appBaseUrl(request)}/api/oauth/youtube/callback`;
  return new google.auth.OAuth2(
    process.env.YOUTUBE_CLIENT_ID!,
    process.env.YOUTUBE_CLIENT_SECRET!,
    redirectUri,
  );
}

export function youtubeAuthUrl(request: Request, state: string): string {
  const client = youtubeOAuthClient(request);
  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.readonly",
    ],
    state,
  });
}

export async function exchangeYouTubeCode(
  request: Request,
  code: string,
): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresAt: Date | null;
  accountId: string;
  accountName: string;
}> {
  const client = youtubeOAuthClient(request);
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);
  const youtube = google.youtube({ version: "v3", auth: client });
  const me = await youtube.channels.list({
    part: ["snippet"],
    mine: true,
  });
  const channel = me.data.items?.[0];
  return {
    accessToken: tokens.access_token || "",
    refreshToken: tokens.refresh_token || "",
    expiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
    accountId: channel?.id || "unknown",
    accountName: channel?.snippet?.title || "YouTube channel",
  };
}

export async function uploadToYouTube(opts: {
  accessToken: string;
  refreshToken: string;
  title: string;
  description: string;
  tags: string[];
  filePath: string;
  scheduledAt: Date | null;
}): Promise<{ externalId: string; externalUrl: string }> {
  if (!youtubeConfigured()) {
    throw new Error("YouTube OAuth is not configured");
  }
  const client = new google.auth.OAuth2(
    process.env.YOUTUBE_CLIENT_ID!,
    process.env.YOUTUBE_CLIENT_SECRET!,
  );
  client.setCredentials({
    access_token: opts.accessToken,
    refresh_token: opts.refreshToken || undefined,
  });
  const youtube = google.youtube({ version: "v3", auth: client });
  const privacyStatus = opts.scheduledAt ? "private" : "public";
  const status: Record<string, unknown> = { privacyStatus };
  if (opts.scheduledAt) {
    status.publishAt = opts.scheduledAt.toISOString();
    status.privacyStatus = "private";
  }
  const res = await youtube.videos.insert({
    part: ["snippet", "status"],
    requestBody: {
      snippet: {
        title: opts.title.slice(0, 100),
        description: opts.description,
        tags: opts.tags.slice(0, 15),
        categoryId: "22",
      },
      status,
    },
    media: {
      body: createReadStream(opts.filePath),
    },
  });
  const id = res.data.id || "";
  return {
    externalId: id,
    externalUrl: id ? `https://www.youtube.com/watch?v=${id}` : "",
  };
}
