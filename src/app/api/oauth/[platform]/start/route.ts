import { privateJsonHeaders, requireViewer } from "@/lib/auth";
import { platformConfigured } from "@/lib/config";
import { upsertConnection } from "@/lib/connections";
import { signOAuthState } from "@/lib/oauth-state";
import { facebookAuthUrl } from "@/lib/platforms/facebook";
import { tiktokAuthUrl } from "@/lib/platforms/tiktok";
import { youtubeAuthUrl } from "@/lib/platforms/youtube";
import type { PlatformId } from "@/lib/types";

export const dynamic = "force-dynamic";

const PLATFORMS: PlatformId[] = ["youtube", "facebook", "tiktok"];

function isPlatform(value: string): value is PlatformId {
  return PLATFORMS.includes(value as PlatformId);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ platform: string }> },
) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { platform: raw } = await context.params;
  if (!isPlatform(raw)) {
    return Response.json(
      { error: "Unknown platform" },
      { status: 400, headers: privateJsonHeaders },
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    demo?: boolean;
  };
  const forceDemo = body.demo === true || !platformConfigured(raw);

  if (forceDemo) {
    const names: Record<PlatformId, string> = {
      youtube: "Demo YouTube Channel",
      facebook: "Demo Facebook Page",
      tiktok: "Demo TikTok",
    };
    await upsertConnection({
      ownerSub: viewer.sub,
      platform: raw,
      accountName: names[raw],
      accountId: `demo_${raw}`,
      accessToken: "demo",
      refreshToken: "",
      expiresAt: null,
      meta: { mode: "demo" },
      demo: true,
    });
    return Response.json(
      { mode: "demo", connected: true },
      { headers: privateJsonHeaders },
    );
  }

  let url: string;
  try {
    const state = signOAuthState({
      platform: raw,
      ownerSub: viewer.sub,
      nonce: crypto.randomUUID(),
    });
    if (raw === "youtube") url = youtubeAuthUrl(request, state);
    else if (raw === "facebook") url = facebookAuthUrl(request, state);
    else url = tiktokAuthUrl(request, state);
  } catch (err) {
    return Response.json(
      {
        error: err instanceof Error ? err.message : "OAuth start failed",
      },
      { status: 500, headers: privateJsonHeaders },
    );
  }

  return Response.json({ mode: "oauth", url }, { headers: privateJsonHeaders });
}
