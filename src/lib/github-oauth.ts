/**
 * ค่าคงที่/ตัวช่วยร่วมของ GitHub Sign-In (OAuth 2.0 Authorization Code)
 *
 * คุกกี้ชั่วคราว 2 ตัว (อายุ 10 นาที, path เฉพาะ /api/auth/github) ใช้ผูกคำขอ
 * ขาไปกับขากลับ: state (กัน CSRF), next (ปลายทางหลังล็อกอิน)
 * หมายเหตุ: GitHub OAuth Apps ไม่รองรับ PKCE → พึ่ง state + client secret ฝั่งเซิร์ฟเวอร์
 */

export const GITHUB_STATE_COOKIE = "gh_state";
export const GITHUB_NEXT_COOKIE = "gh_next";
export const GITHUB_COOKIE_PATH = "/api/auth/github";
const GITHUB_COOKIE_MAX_AGE = 600;

export const PRODUCTION_ORIGIN = "https://www.lanprojects.com";

export function githubCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: GITHUB_COOKIE_PATH,
    maxAge: GITHUB_COOKIE_MAX_AGE,
  };
}

/**
 * redirect URI ต้องตรงกับที่ลงทะเบียนใน GitHub OAuth App เป๊ะ
 * โลคอลใช้ localhost:3000; ที่เหลือใช้โดเมนจริงเสมอ (ไม่ตาม host ที่อาจถูกปลอม)
 */
export function githubRedirectUri(origin: string): string {
  return origin === "http://localhost:3000"
    ? "http://localhost:3000/api/auth/github/callback"
    : `${PRODUCTION_ORIGIN}/api/auth/github/callback`;
}

export function githubClientId(): string {
  return (process.env.GITHUB_CLIENT_ID ?? "").trim();
}

export function githubClientSecret(): string {
  return (process.env.GITHUB_CLIENT_SECRET ?? "").trim();
}

export function githubConfigured(): boolean {
  return githubClientId() !== "" && githubClientSecret() !== "";
}
