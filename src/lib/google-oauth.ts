/**
 * ค่าคงที่/ตัวช่วยร่วมของ Google Sign-In (OAuth 2.0 Authorization Code + PKCE)
 *
 * คุกกี้ชั่วคราว 3 ตัว (อายุ 10 นาที, path เฉพาะ /api/auth/google) ใช้ผูกคำขอ
 * ขาไปกับขากลับ: state (กัน CSRF), verifier (PKCE), next (ปลายทางหลังล็อกอิน)
 */

export const GOOGLE_STATE_COOKIE = "g_state";
export const GOOGLE_VERIFIER_COOKIE = "g_verifier";
export const GOOGLE_NEXT_COOKIE = "g_next";
export const GOOGLE_COOKIE_PATH = "/api/auth/google";
const GOOGLE_COOKIE_MAX_AGE = 600;

export const PRODUCTION_ORIGIN = "https://www.lanprojects.com";

export function googleCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: GOOGLE_COOKIE_PATH,
    maxAge: GOOGLE_COOKIE_MAX_AGE,
  };
}

/** กติกาเดียวกับ loginAction: รับเฉพาะ path ภายในเว็บ */
export function sanitizeNext(target: string | null | undefined): string {
  const t = target ?? "";
  return /^\/(?!\/)/.test(t) && !/[\\\s]/.test(t) ? t : "";
}

/**
 * redirect URI ต้องตรงกับที่ลงทะเบียนใน Google Cloud Console เป๊ะ
 * โลคอลใช้ localhost:3000; ที่เหลือใช้โดเมนจริงเสมอ (ไม่ตาม host ที่อาจถูกปลอม)
 */
export function googleRedirectUri(origin: string): string {
  return origin === "http://localhost:3000"
    ? "http://localhost:3000/api/auth/google/callback"
    : `${PRODUCTION_ORIGIN}/api/auth/google/callback`;
}

export function googleClientId(): string {
  return (process.env.GOOGLE_CLIENT_ID ?? "").trim();
}

export function googleClientSecret(): string {
  return (process.env.GOOGLE_CLIENT_SECRET ?? "").trim();
}

export function googleConfigured(): boolean {
  return googleClientId() !== "" && googleClientSecret() !== "";
}
