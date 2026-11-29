import type { PlatformId } from "./types";

export function youtubeConfigured(): boolean {
  return Boolean(
    process.env.YOUTUBE_CLIENT_ID?.trim() &&
      process.env.YOUTUBE_CLIENT_SECRET?.trim(),
  );
}

export function facebookConfigured(): boolean {
  return Boolean(
    process.env.FACEBOOK_APP_ID?.trim() &&
      process.env.FACEBOOK_APP_SECRET?.trim(),
  );
}

export function tiktokConfigured(): boolean {
  return Boolean(
    process.env.TIKTOK_CLIENT_KEY?.trim() &&
      process.env.TIKTOK_CLIENT_SECRET?.trim(),
  );
}

export function platformConfigured(platform: PlatformId): boolean {
  switch (platform) {
    case "youtube":
      return youtubeConfigured();
    case "facebook":
      return facebookConfigured();
    case "tiktok":
      return tiktokConfigured();
  }
}

export function oauthStateSecret(): string {
  const secret = process.env.OAUTH_STATE_SECRET?.trim();
  if (!secret) {
    throw new Error(
      "OAUTH_STATE_SECRET is required for real OAuth (demo mode does not need it)",
    );
  }
  return secret;
}

export function appBaseUrl(request: Request): string {
  const env = process.env.APP_BASE_URL?.trim();
  if (env) return env.replace(/\/$/, "");
  const proto = request.headers.get("x-forwarded-proto") || "http";
  const host =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    "127.0.0.1:3000";
  return `${proto}://${host}`;
}

export function isDemoMode(platform: PlatformId): boolean {
  return !platformConfigured(platform);
}
