import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { privateJsonHeaders, requireViewer } from "@/lib/auth";
import { getConnection } from "@/lib/connections";
import {
  createUpload,
  getUpload,
  listUploads,
  processUploadTargets,
} from "@/lib/uploads";
import type { TargetPlatform } from "@/lib/types";
import { targetToConnectionPlatform } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

const ALLOWED: TargetPlatform[] = [
  "youtube",
  "facebook_feed",
  "facebook_reels",
  "tiktok",
];

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const uploads = await listUploads(viewer.sub);
  return Response.json({ uploads }, { headers: privateJsonHeaders });
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json(
      { error: "Invalid multipart body" },
      { status: 400, headers: privateJsonHeaders },
    );
  }

  const title = String(form.get("title") || "").trim();
  const description = String(form.get("description") || "").trim();
  const tagsRaw = String(form.get("tags") || "");
  const scheduledRaw = String(form.get("scheduledAt") || "").trim();
  const targetsRaw = String(form.get("targets") || "[]");
  const file = form.get("video");

  if (!title) {
    return Response.json(
      { error: "Title is required" },
      { status: 400, headers: privateJsonHeaders },
    );
  }
  if (!(file instanceof File) || file.size === 0) {
    return Response.json(
      { error: "A video file is required" },
      { status: 400, headers: privateJsonHeaders },
    );
  }
  const nameLower = (file.name || "").toLowerCase();
  const looksVideo =
    file.type.startsWith("video/") ||
    /\.(mp4|mov|m4v|webm|mkv)$/i.test(nameLower);
  if (!looksVideo) {
    return Response.json(
      {
        error:
          "That file is not a video. Use an MP4 or MOV (photos like JPG/PNG will not post).",
      },
      { status: 400, headers: privateJsonHeaders },
    );
  }
  if (file.size > 200 * 1024 * 1024) {
    return Response.json(
      { error: "Video must be under 200MB for this app" },
      { status: 400, headers: privateJsonHeaders },
    );
  }

  let targets: TargetPlatform[] = [];
  try {
    const parsed = JSON.parse(targetsRaw) as unknown;
    if (Array.isArray(parsed)) {
      targets = parsed.filter((t): t is TargetPlatform =>
        ALLOWED.includes(t as TargetPlatform),
      );
    }
  } catch {
    targets = [];
  }
  targets = [...new Set(targets)];
  if (targets.length === 0) {
    return Response.json(
      { error: "Select at least one platform" },
      { status: 400, headers: privateJsonHeaders },
    );
  }

  for (const target of targets) {
    const conn = await getConnection(
      viewer.sub,
      targetToConnectionPlatform(target),
    );
    if (!conn) {
      return Response.json(
        {
          error: `Connect ${targetToConnectionPlatform(target)} before uploading`,
        },
        { status: 400, headers: privateJsonHeaders },
      );
    }
  }

  const tags = tagsRaw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 20);
  const scheduledAt = scheduledRaw ? new Date(scheduledRaw) : null;
  if (scheduledAt && Number.isNaN(scheduledAt.getTime())) {
    return Response.json(
      { error: "Invalid schedule time" },
      { status: 400, headers: privateJsonHeaders },
    );
  }

  const uploadId = await createUpload({
    ownerSub: viewer.sub,
    title,
    description,
    tags,
    scheduledAt,
    videoName: file.name || "video.mp4",
    videoSize: file.size,
    targets,
  });

  const dir = join(tmpdir(), "ripple-uploads");
  await mkdir(dir, { recursive: true });
  const filePath = join(dir, `${uploadId}.bin`);
  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(filePath, buffer);

  // Process in-background-ish but await so demo completes before response for small files;
  // still return the created upload either way via finally pattern.
  await processUploadTargets({
    ownerSub: viewer.sub,
    uploadId,
    filePath,
  });

  const upload = await getUpload(viewer.sub, uploadId);
  return Response.json({ upload }, { headers: privateJsonHeaders });
}
