import {
  facebookConfigured,
  tiktokConfigured,
  youtubeConfigured,
} from "@/lib/config";
import { privateJsonHeaders, requireViewer } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  return Response.json(
    {
      viewer: {
        name: viewer.name,
        email: viewer.email,
        simulated: viewer.simulated === true,
      },
      platforms: {
        youtube: { configured: youtubeConfigured() },
        facebook: { configured: facebookConfigured() },
        tiktok: { configured: tiktokConfigured() },
      },
      demoAvailable: true,
    },
    { headers: privateJsonHeaders },
  );
}
