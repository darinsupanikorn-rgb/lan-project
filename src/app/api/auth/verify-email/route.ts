import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { transaction } from "@/lib/db";
import { VERIFY_CONFIRM_IP, attemptHash } from "@/lib/rate-limit";
import { isOverLimit, recordAttempt, sweepAttempts } from "@/lib/rate-limit-store";

type VerifyResult = "ok" | "invalid" | "taken";

function redirectStatus(req: NextRequest, status: VerifyResult | "slow"): NextResponse {
  return NextResponse.redirect(new URL(`/verify-email?status=${status}`, req.url), 303);
}

/** กันบอทตรวจลิงก์ของระบบอีเมล (HEAD request) ไม่ให้เผลอใช้ single-use token ไปก่อนผู้ใช้กดจริง */
export async function HEAD() {
  return new NextResponse(null, { status: 200 });
}

/** ยืนยันอีเมลจาก single-use SHA-256 token (ทั้งกรณีสมัครสมาชิกใหม่ และกรณีเปลี่ยนอีเมลผ่าน pending_email) */
export async function GET(req: NextRequest) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  const ipKey = attemptHash("verify-email-cb", "", ip);
  if (await isOverLimit(ipKey, "verify-email-cb", VERIFY_CONFIRM_IP)) {
    return redirectStatus(req, "slow");
  }
  await recordAttempt(ipKey, "verify-email-cb");
  await sweepAttempts();

  const token = (req.nextUrl.searchParams.get("token") ?? "").trim();
  if (!/^[a-f0-9]{64}$/.test(token)) {
    return redirectStatus(req, "invalid");
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");

  const result = await transaction(async (tx): Promise<VerifyResult> => {
    const row = await tx
      .prepare(
        `SELECT id,
                coalesce(email, '') AS email,
                coalesce(pending_email, '') AS pending_email,
                coalesce(social_google, 0) AS social_google
         FROM users
         WHERE email_verify_token_hash = ?
           AND email_verify_expires_at > now()
         FOR UPDATE`,
      )
      .get<{
        id: string;
        email: string;
        pending_email: string;
        social_google: number;
      }>(tokenHash);

    if (!row) return "invalid";

    const isPendingChange = row.pending_email.trim() !== "";
    const targetEmail = (isPendingChange ? row.pending_email : row.email).trim();

    if (
      !targetEmail ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail) ||
      (isPendingChange && Number(row.social_google) === 1)
    ) {
      await tx
        .prepare(
          `UPDATE users
           SET pending_email = '',
               email_verify_token_hash = NULL,
               email_verify_expires_at = NULL
           WHERE id = ?`,
        )
        .run(row.id);
      return "invalid";
    }

    await tx
      .prepare("SELECT pg_advisory_xact_lock(hashtext(?))")
      .get(`email:${targetEmail.toLowerCase()}`);

    // ตรวจว่ามีบัญชีอื่นที่ยืนยันอีเมลนี้ไปแล้วหรือยัง
    const verifiedClash = await tx
      .prepare(
        `SELECT id
         FROM users
         WHERE email <> ''
           AND coalesce(email_verified, false) = true
           AND lower(email) = lower(?)
           AND id <> ?`,
      )
      .get<{ id: string }>(targetEmail, row.id);

    if (verifiedClash) {
      if (isPendingChange) {
        await tx
          .prepare(
            `UPDATE users
             SET pending_email = '',
                 email_verify_token_hash = NULL,
                 email_verify_expires_at = NULL
             WHERE id = ?`,
          )
          .run(row.id);
      } else {
        await tx
          .prepare(
            `UPDATE users
             SET email = '',
                 email_verified = false,
                 email_verified_at = NULL,
                 email_verify_token_hash = NULL,
                 email_verify_expires_at = NULL
             WHERE id = ?`,
          )
          .run(row.id);
      }
      return "taken";
    }

    // ปลดอีเมลที่ยังไม่ยืนยันออกจากบัญชีอื่นที่อาจกรอกซ้ำค้างไว้ เพื่อไม่ให้ติด Unique Index
    await tx
      .prepare(
        `UPDATE users
         SET email = '',
             email_verified = false,
             email_verified_at = NULL,
             email_verify_token_hash = CASE WHEN coalesce(pending_email, '') = '' THEN NULL ELSE email_verify_token_hash END,
             email_verify_expires_at = CASE WHEN coalesce(pending_email, '') = '' THEN NULL ELSE email_verify_expires_at END
         WHERE email <> ''
           AND coalesce(email_verified, false) = false
           AND lower(email) = lower(?)
           AND id <> ?`,
      )
      .run(targetEmail, row.id);

    await tx
      .prepare(
        `UPDATE users
         SET pending_email = '',
             email_verify_token_hash = NULL,
             email_verify_expires_at = NULL
         WHERE pending_email <> ''
           AND lower(pending_email) = lower(?)
           AND id <> ?`,
      )
      .run(targetEmail, row.id);

    // โปรโมต pending_email → email (ถ้าเป็นการเปลี่ยนอีเมล) ตั้งสถานะยืนยันแล้ว และล้าง token ทันที (single-use)
    await tx
      .prepare(
        `UPDATE users
         SET email = ?,
             pending_email = '',
             email_verified = true,
             email_verified_at = now(),
             email_verify_token_hash = NULL,
             email_verify_expires_at = NULL
         WHERE id = ?`,
      )
      .run(targetEmail, row.id);

    return "ok";
  });

  if (result === "ok") {
    revalidatePath("/settings");
    revalidatePath("/");
  }

  return redirectStatus(req, result);
}
