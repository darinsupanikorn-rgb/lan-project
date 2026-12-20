import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  GOOGLE_NEXT_COOKIE,
  GOOGLE_STATE_COOKIE,
  GOOGLE_VERIFIER_COOKIE,
  googleClientId,
  googleConfigured,
  googleCookieOptions,
  googleRedirectUri,
  sanitizeNext,
} from "@/lib/google-oauth";

/** เริ่ม Google Sign-In: สร้าง state + PKCE แล้วพาไปหน้า consent ของ Google */
export async function GET(req: NextRequest) {
  if (!googleConfigured()) {
    return NextResponse.redirect(new URL("/login?error=google", req.url));
  }

  const state = randomBytes(32).toString("hex");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const next = sanitizeNext(req.nextUrl.searchParams.get("next"));

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", googleClientId());
  authUrl.searchParams.set("redirect_uri", googleRedirectUri(req.nextUrl.origin));
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("prompt", "select_account");

  const res = NextResponse.redirect(authUrl);
  const opts = googleCookieOptions();
  res.cookies.set(GOOGLE_STATE_COOKIE, state, opts);
  res.cookies.set(GOOGLE_VERIFIER_COOKIE, verifier, opts);
  if (next) res.cookies.set(GOOGLE_NEXT_COOKIE, next, opts);
  else res.cookies.set(GOOGLE_NEXT_COOKIE, "", { ...opts, maxAge: 0 });
  return res;
}
