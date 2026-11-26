import { upsertConnection } from "@/lib/connections";
import { verifyOAuthState } from "@/lib/oauth-state";
import { exchangeFacebookCode } from "@/lib/platforms/facebook";
import { exchangeTikTokCode } from "@/lib/platforms/tiktok";
import { exchangeYouTubeCode } from "@/lib/platforms/youtube";
import type { PlatformId } from "@/lib/types";
import { appBaseUrl } from "@/lib/config";

export const dynamic = "force-dynamic";

function redirectHome(request: Request, query: Record<string, string>) {
  const url = new URL("/", appBaseUrl(request));
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  return Response.redirect(url.toString(), 302);
}

export async function GET(
  request: Request,
  context: { params: Promise<{ platform: string }> },
) {
  const { platform: raw } = await context.params;
  const platform = raw as PlatformId;
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  if (oauthError) {
    return redirectHome(request, {
      oauth: "error",
      platform,
      message: oauthError,
    });
  }
  if (!code || !state) {
    return redirectHome(request, {
      oauth: "error",
      platform,
      message: "missing_code",
    });
  }

  const payload = verifyOAuthState(state);
  if (!payload || payload.platform !== platform) {
    return redirectHome(request, {
      oauth: "error",
      platform,
      message: "invalid_state",
    });
  }

  try {
    if (platform === "youtube") {
      const tokens = await exchangeYouTubeCode(request, code);
      await upsertConnection({
        ownerSub: payload.ownerSub,
        platform,
        accountName: tokens.accountName,
        accountId: tokens.accountId,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt,
        demo: false,
      });
    } else if (platform === "facebook") {
      const tokens = await exchangeFacebookCode(request, code);
      await upsertConnection({
        ownerSub: payload.ownerSub,
        platform,
        accountName: tokens.accountName,
        accountId: tokens.accountId,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt,
        meta: tokens.meta,
        demo: false,
      });
    } else if (platform === "tiktok") {
      const tokens = await exchangeTikTokCode(request, code);
      await upsertConnection({
        ownerSub: payload.ownerSub,
        platform,
        accountName: tokens.accountName,
        accountId: tokens.accountId,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt,
        demo: false,
      });
    } else {
      return redirectHome(request, {
        oauth: "error",
        platform,
        message: "unknown_platform",
      });
    }
  } catch (err) {
    return redirectHome(request, {
      oauth: "error",
      platform,
      message:
        err instanceof Error ? err.message.slice(0, 180) : "oauth_failed",
    });
  }

  return redirectHome(request, { oauth: "connected", platform });
}
