import type { TargetPlatform } from "../types";

const DELAY_MS: Record<TargetPlatform, number> = {
  youtube: 1200,
  facebook_feed: 900,
  facebook_reels: 1400,
  tiktok: 1100,
};

export async function demoUpload(
  target: TargetPlatform,
  title: string,
): Promise<{ externalId: string; externalUrl: string }> {
  await new Promise((r) => setTimeout(r, DELAY_MS[target]));
  const id = `demo_${target}_${crypto.randomUUID().slice(0, 8)}`;
  const urls: Record<TargetPlatform, string> = {
    youtube: `https://youtube.com/shorts/${id}`,
    facebook_feed: `https://facebook.com/watch/?v=${id}`,
    facebook_reels: `https://facebook.com/reel/${id}`,
    tiktok: `https://tiktok.com/@demo/video/${id}`,
  };
  // Rare intentional demo failure for realism when title contains "fail-demo"
  if (title.toLowerCase().includes("fail-demo") && target === "tiktok") {
    throw new Error("Demo failure: TikTok rejected the sample upload.");
  }
  return { externalId: id, externalUrl: urls[target] };
}
