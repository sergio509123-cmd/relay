import { createHmac, timingSafeEqual } from "node:crypto";
import { oauthStateSecret } from "./config";

type StatePayload = {
  platform: string;
  ownerSub: string;
  nonce: string;
  exp: number;
};

export function signOAuthState(payload: Omit<StatePayload, "exp">): string {
  const full: StatePayload = {
    ...payload,
    exp: Date.now() + 15 * 60 * 1000,
  };
  const body = Buffer.from(JSON.stringify(full)).toString("base64url");
  const sig = createHmac("sha256", oauthStateSecret())
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

export function verifyOAuthState(state: string): StatePayload | null {
  const [body, sig] = state.split(".");
  if (!body || !sig) return null;
  let expected: string;
  try {
    expected = createHmac("sha256", oauthStateSecret())
      .update(body)
      .digest("base64url");
  } catch {
    return null;
  }
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  } catch {
    return null;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as StatePayload;
    if (!payload.exp || payload.exp < Date.now()) return null;
    if (!payload.platform || !payload.ownerSub || !payload.nonce) return null;
    return payload;
  } catch {
    return null;
  }
}
