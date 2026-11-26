import { requireIdentity } from "../../cursor/identity";

export async function requireViewer(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) {
    return identity;
  }
  if (identity.kind === "key") {
    return Response.json(
      { error: "API keys cannot use the uploader UI routes" },
      { status: 403, headers: { "cache-control": "private, no-store" } },
    );
  }
  return identity;
}

export const privateJsonHeaders = {
  "cache-control": "private, no-store",
} as const;
