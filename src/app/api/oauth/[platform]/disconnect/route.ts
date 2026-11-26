import { privateJsonHeaders, requireViewer } from "@/lib/auth";
import { deleteConnection } from "@/lib/connections";
import type { PlatformId } from "@/lib/types";

export const dynamic = "force-dynamic";

const PLATFORMS: PlatformId[] = ["youtube", "facebook", "tiktok"];

export async function POST(
  request: Request,
  context: { params: Promise<{ platform: string }> },
) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { platform: raw } = await context.params;
  if (!PLATFORMS.includes(raw as PlatformId)) {
    return Response.json(
      { error: "Unknown platform" },
      { status: 400, headers: privateJsonHeaders },
    );
  }

  const removed = await deleteConnection(viewer.sub, raw as PlatformId);
  return Response.json(
    { disconnected: removed },
    { headers: privateJsonHeaders },
  );
}
