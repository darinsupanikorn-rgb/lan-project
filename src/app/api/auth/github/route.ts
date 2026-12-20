import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { sanitizeNext } from "@/lib/google-oauth";
import {
  GITHUB_NEXT_COOKIE,
  GITHUB_STATE_COOKIE,
  githubClientId,
  githubConfigured,
  githubCookieOptions,
  githubRedirectUri,
} from "@/lib/github-oauth";

/** เริ่ม GitHub Sign-In: สร้าง state แล้วพาไปหน้า authorize ของ GitHub */
export async function GET(req: NextRequest) {
  if (!githubConfigured()) {
    return NextResponse.redirect(new URL("/login?error=github", req.url));
  }

  const state = randomBytes(32).toString("hex");
  const next = sanitizeNext(req.nextUrl.searchParams.get("next"));

  const authUrl = new URL("https://github.com/login/oauth/authorize");
  authUrl.searchParams.set("client_id", githubClientId());
  authUrl.searchParams.set("redirect_uri", githubRedirectUri(req.nextUrl.origin));
  authUrl.searchParams.set("scope", "read:user user:email");
  authUrl.searchParams.set("state", state);

  const res = NextResponse.redirect(authUrl);
  const opts = githubCookieOptions();
  res.cookies.set(GITHUB_STATE_COOKIE, state, opts);
  if (next) res.cookies.set(GITHUB_NEXT_COOKIE, next, opts);
  else res.cookies.set(GITHUB_NEXT_COOKIE, "", { ...opts, maxAge: 0 });
  return res;
}
