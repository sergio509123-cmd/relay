import { privateJsonHeaders, requireViewer } from "@/lib/auth";
import { getUpload } from "@/lib/uploads";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const { id } = await context.params;
  const upload = await getUpload(viewer.sub, id);
  if (!upload) {
    return Response.json(
      { error: "Not found" },
      { status: 404, headers: privateJsonHeaders },
    );
  }
  return Response.json({ upload }, { headers: privateJsonHeaders });
}
