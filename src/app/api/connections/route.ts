import { listConnections } from "@/lib/connections";
import { privateJsonHeaders, requireViewer } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const connections = await listConnections(viewer.sub);
  return Response.json({ connections }, { headers: privateJsonHeaders });
}
