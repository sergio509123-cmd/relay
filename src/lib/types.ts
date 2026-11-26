export type PlatformId = "youtube" | "facebook" | "tiktok";

export type TargetPlatform =
  | "youtube"
  | "facebook_feed"
  | "facebook_reels"
  | "tiktok";

export type UploadStatus = "pending" | "uploading" | "success" | "failed";

export type ConnectionRow = {
  id: string;
  owner_sub: string;
  platform: PlatformId;
  account_name: string;
  account_id: string;
  access_token: string;
  refresh_token: string;
  token_expires_at: string | null;
  meta: Record<string, unknown>;
  demo: boolean;
  connected_at: string;
};

export type ConnectionPublic = {
  platform: PlatformId;
  connected: boolean;
  demo: boolean;
  accountName: string;
  accountId: string;
  connectedAt: string | null;
  configured: boolean;
};

export type UploadTargetPublic = {
  id: string;
  platform: TargetPlatform;
  status: UploadStatus;
  errorMessage: string | null;
  externalId: string | null;
  externalUrl: string | null;
  updatedAt: string;
};

export type UploadPublic = {
  id: string;
  title: string;
  description: string;
  tags: string[];
  scheduledAt: string | null;
  videoName: string;
  videoSize: number;
  createdAt: string;
  targets: UploadTargetPublic[];
};

export const TARGET_LABELS: Record<TargetPlatform, string> = {
  youtube: "YouTube",
  facebook_feed: "Facebook Feed",
  facebook_reels: "Reels",
  tiktok: "TikTok",
};

export const PLATFORM_LABELS: Record<PlatformId, string> = {
  youtube: "YouTube",
  facebook: "Facebook",
  tiktok: "TikTok",
};

export function targetToConnectionPlatform(
  target: TargetPlatform,
): PlatformId {
  if (target === "facebook_feed" || target === "facebook_reels") {
    return "facebook";
  }
  return target;
}
