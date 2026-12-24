import Link from "next/link";
import { redirect } from "next/navigation";
import PasswordInput from "@/components/PasswordInput";
import UploadField from "@/components/UploadField";
import {
  cancelPendingEmailAction,
  deleteAccountAction,
  resendEmailVerificationAction,
  updateAppearanceAction,
  updateNotificationsAction,
  updatePasswordAction,
  updatePrivacyAction,
  updateProfileSettingsAction,
  updateSecurityAction,
} from "@/app/actions";
import { getCurrentUser } from "@/lib/session";
import { isAdminSessionUser } from "@/lib/admin";

export const dynamic = "force-dynamic";

const AVATARS: { key: string; a: string; b: string; label: string }[] = [
  { key: "blue", a: "#4b8ef8", b: "#0f9d58", label: "ฟ้า-เขียว" },
  { key: "teal", a: "#12a8a0", b: "#1a6ef5", label: "เขียวน้ำทะเล" },
  { key: "green", a: "#0f9d58", b: "#38a3f2", label: "เขียว" },
  { key: "violet", a: "#1a6ef5", b: "#8b5cf6", label: "ม่วง" },
  { key: "amber", a: "#e0a33a", b: "#c2410c", label: "ส้ม" },
  { key: "slate", a: "#64748b", b: "#1e293b", label: "เทา" },
];

const TRACKS = [
  "Full-stack",
  "Frontend",
  "Backend",
  "Mobile",
  "Data / AI",
  "Game",
  "Design",
  "อื่น ๆ",
];

const TZ = [
  "Asia/Bangkok",
  "Asia/Singapore",
  "Asia/Tokyo",
  "UTC",
  "America/New_York",
  "Europe/London",
];

const MESSAGES: Record<string, string> = {
  profile: "บันทึกโปรไฟล์แล้ว",
  email_pending:
    "บันทึกโปรไฟล์แล้ว — ส่งลิงก์ยืนยันไปยังอีเมลใหม่แล้ว อีเมลหลักจะเปลี่ยนเมื่อคลิกลิงก์ยืนยัน",
  email_resent: "ส่งลิงก์ยืนยันอีเมลอีกครั้งแล้ว กรุณาตรวจสอบกล่องจดหมายของคุณ",
  email_cancelled: "ยกเลิกคำขอเปลี่ยนอีเมลที่รอยืนยันแล้ว",
  password: "ตั้งรหัสผ่านใหม่แล้ว",
  security: "บันทึกการตั้งค่าความปลอดภัยแล้ว",
  notifications: "บันทึกการแจ้งเตือนแล้ว",
  appearance: "บันทึกการแสดงผลแล้ว",
  privacy: "บันทึกความเป็นส่วนตัวแล้ว",
};

const ERRORS: Record<string, string> = {
  long: "รหัสผ่านยาวเกิน 4096 ไบต์",
  short: "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร",
  mismatch: "รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน",
  wrongpass: "รหัสผ่านปัจจุบันไม่ถูกต้อง",
  confirm: "พิมพ์ชื่อผู้ใช้ไม่ตรง — ยังไม่ลบบัญชี",
  avatar: "รูปไม่ผ่าน — ต้องเป็น PNG/JPG/WebP/GIF และไม่เกิน 4 MB",
  username_format: "ชื่อผู้ใช้ต้องเป็น a–z, 0–9 หรือ _ ยาว 3–24 ตัว",
  username_taken: "ชื่อผู้ใช้นี้มีคนใช้แล้ว",
  username_cooldown: "เปลี่ยนชื่อผู้ใช้ได้เดือนละครั้ง",
  email_format: "รูปแบบอีเมลไม่ถูกต้อง",
  email_taken: "อีเมลนี้ได้รับการยืนยันกับบัญชีอื่นไปแล้ว",
  email_slow: "ส่งลิงก์ยืนยันอีเมลถี่เกินไป กรุณารอสักครู่แล้วลองใหม่",
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  const isAdmin = await isAdminSessionUser(user);

  const { saved, error } = await searchParams;
  const currentAvatar =
    AVATARS.find((a) => a.a === user.avatar[0] && a.b === user.avatar[1])?.key ?? "blue";

  const nextNameAt = user.usernameChangedAt
    ? new Date(new Date(user.usernameChangedAt).getTime() + 30 * 86400000)
    : null;
  const usernameNote =
    nextNameAt && nextNameAt > new Date()
      ? `เปลี่ยนได้อีกครั้งหลัง ${nextNameAt.toLocaleDateString("th-TH", {
          day: "numeric",
          month: "short",
          year: "2-digit",
        })}`
      : "a–z, 0–9 หรือ _ · ยาว 3–24 ตัว";

  const emailStatusNote = user.socialGoogle
    ? "เชื่อมต่อกับบัญชี Google (ยืนยันแล้ว)"
    : user.pendingEmail
      ? `อีเมลหลักปัจจุบัน: ${user.email || "ยังไม่ได้ตั้ง"} · รอยืนยัน: ${user.pendingEmail}`
      : user.email
        ? user.emailVerified
          ? "สถานะ: ยืนยันอีเมลแล้ว"
          : "สถานะ: ยังไม่ยืนยันอีเมล (กรุณาคลิกลิงก์ยืนยันในอีเมล)"
        : "เมื่อกรอกอีเมลใหม่ ระบบจะส่งลิงก์ยืนยันไปให้ก่อนเริ่มใช้งาน";

  return (
    <main className="narrow narrow-wide">
      <h1 className="page-title">ตั้งค่า</h1>
      <p className="page-sub">
        จัดการโปรไฟล์ บัญชี การแจ้งเตือน การแสดงผล และความเป็นส่วนตัว
      </p>

      <nav className="settings-nav">
        <a href="#profile">โปรไฟล์</a>
        <a href="#account">บัญชีและความปลอดภัย</a>
        <a href="#notifications">การแจ้งเตือน</a>
        <a href="#appearance">การแสดงผลและภาษา</a>
        <a href="#privacy">ความเป็นส่วนตัว</a>
        {isAdmin && <a href="#admin">แอดมิน</a>}
        <a href="#danger">ลบบัญชี</a>
      </nav>

      {isAdmin && (
        <section className="panel settings-sec" id="admin">
          <div className="settings-head">
            <h2>แอดมิน</h2>
            <p>เฉพาะบัญชีผู้ดูแลระบบ</p>
          </div>
          <p className="page-sub">อนุมัติโปรเจคที่รอตรวจ ดูแลรายงานผู้ใช้ และปลดระงับบัญชี</p>
          <Link className="btn primary" href="/admin/moderation">เปิดคิวตรวจสอบ</Link>{" "}
          <Link className="btn ghost" href="/admin">แดชบอร์ดแอดมิน</Link>
        </section>
      )}

      {/* ---------------- 1. PROFILE ---------------- */}
      <section className="panel settings-sec" id="profile">
        <div className="settings-head">
          <h2>โปรไฟล์</h2>
          <p>รูปโปรไฟล์ ชื่อที่แสดง ข้อมูลติดต่อ และประวัติย่อ</p>
        </div>
        {saved &&
          ["profile", "email_pending", "email_resent", "email_cancelled"].includes(saved) &&
          MESSAGES[saved] && <div className="alert ok">{MESSAGES[saved]}</div>}
        {error &&
          [
            "avatar",
            "username_format",
            "username_taken",
            "username_cooldown",
            "email_format",
            "email_taken",
            "email_slow",
          ].includes(error) &&
          ERRORS[error] && <div className="alert bad">{ERRORS[error]}</div>}

        {!user.socialGoogle && user.pendingEmail && (
          <div className="alert">
            <p style={{ margin: "0 0 8px" }}>
              รอยืนยันการเปลี่ยนอีเมลเป็น <strong>{user.pendingEmail}</strong> — อีเมลหลักจะยังไม่เปลี่ยนจนกว่าจะคลิกลิงก์ในอีเมลนั้น
            </p>
            <div className="form-actions">
              <form action={resendEmailVerificationAction}>
                <button className="btn soft" type="submit">
                  ส่งลิงก์ยืนยันอีกครั้ง
                </button>
              </form>
              <form action={cancelPendingEmailAction}>
                <button className="btn ghost" type="submit">
                  ยกเลิกการเปลี่ยนอีเมล
                </button>
              </form>
            </div>
          </div>
        )}

        {!user.socialGoogle && !user.pendingEmail && user.email && !user.emailVerified && (
          <div className="alert">
            <p style={{ margin: "0 0 8px" }}>
              อีเมล <strong>{user.email}</strong> ยังไม่ได้รับการยืนยัน — กรุณาคลิกลิงก์ในอีเมลเพื่อยืนยันตัวตน
            </p>
            <div className="form-actions">
              <form action={resendEmailVerificationAction}>
                <button className="btn soft" type="submit">
                  ส่งลิงก์ยืนยันอีเมล
                </button>
              </form>
            </div>
          </div>
        )}

        <form className="form" action={updateProfileSettingsAction}>
          <div className="field">
            <span className="field-label">รูปโปรไฟล์ (สี)</span>
            <div className="avatar-current">
              <span
                className="av avatar-big"
                style={{ "--av-a": user.avatar[0], "--av-b": user.avatar[1] } as React.CSSProperties}
                aria-hidden="true"
              >
                {user.initial}
              </span>
              <span className="field-note">สีปัจจุบัน — เลือกสีด้านล่างแล้วกดบันทึกโปรไฟล์เพื่อเปลี่ยน</span>
            </div>
            <div className="avatar-picker">
              {AVATARS.map((a) => (
                <label key={a.key} className="avatar-opt">
                  <input
                    type="radio"
                    name="avatar"
                    value={a.key}
                    defaultChecked={a.key === currentAvatar}
                  />
                  <span
                    className="avatar-swatch"
                    style={{ "--av-a": a.a, "--av-b": a.b } as React.CSSProperties}
                  >
                    {user.initial}
                  </span>
                  <span className="avatar-label">{a.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="field">
            <span className="field-label">รูปโปรไฟล์ (อัปโหลด)</span>
            <div className="avatar-upload">
              {user.avatarUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img className="avatar-preview" src={user.avatarUrl} alt="รูปโปรไฟล์ปัจจุบัน" />
              ) : (
                <span
                  className="avatar-preview avatar-initial"
                  style={{
                    background: `linear-gradient(140deg, ${user.avatar[0]}, ${user.avatar[1]})`,
                  }}
                  aria-hidden="true"
                >
                  {user.initial}
                </span>
              )}
              <div className="avatar-upload-main">
                <UploadField
                  name="avatarFile"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  label="อัปโหลดรูปโปรไฟล์"
                />
                <p className="field-note">
                  PNG / JPG / WebP / GIF · ไม่เกิน 4 MB · ถ้ามีรูปจะใช้รูปแทนสี
                </p>
                {user.avatarUrl && (
                  <label className="check-line">
                    <input type="checkbox" name="removeAvatar" /> กลับไปใช้สีแทนรูป
                  </label>
                )}
              </div>
            </div>
          </div>

          <div className="field">
            <span className="field-label">รูปหน้าปก (อัปโหลด)</span>
            <div className="avatar-upload">
              {user.coverUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img className="cover-preview" src={user.coverUrl} alt="รูปหน้าปกปัจจุบัน" />
              ) : (
                <span
                  className="cover-preview cover-gradient"
                  style={{
                    background: `linear-gradient(140deg, ${user.avatar[0]}, ${user.avatar[1]})`,
                  }}
                  aria-hidden="true"
                />
              )}
              <div className="avatar-upload-main">
                <UploadField
                  name="coverFile"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  label="อัปโหลดภาพหน้าปก"
                />
                <p className="field-note">
                  แนะนำภาพแนวนอน · PNG / JPG / WebP / GIF · ไม่เกิน 4 MB
                </p>
                {user.coverUrl && (
                  <label className="check-line">
                    <input type="checkbox" name="removeCover" /> เอารูปหน้าปกออก
                  </label>
                )}
              </div>
            </div>
          </div>

          <div className="field-row">
            <label className="field">
              <span className="field-label">ชื่อที่แสดง</span>
              <input name="name" defaultValue={user.name} maxLength={60} required />
            </label>
            <label className="field">
              <span className="field-label">ชื่อผู้ใช้ (เปลี่ยนได้เดือนละครั้ง)</span>
              <input
                name="username"
                defaultValue={user.username}
                maxLength={24}
                pattern="[A-Za-z0-9_]{3,24}"
              />
              <span className="field-note">{usernameNote}</span>
            </label>
          </div>

          <div className="field">
            <span className="field-label">คุณเป็นใคร</span>
            <div className="role-picker">
              {[
                { key: "viewer", label: "คนที่มาดูโปรเจค", note: "ดู ชื่นชอบ และแชทกับนักพัฒนา" },
                { key: "developer", label: "นักพัฒนา", note: "ลงโปรเจคของตัวเอง" },
                { key: "both", label: "ทั้งคู่", note: "ดูและลงโปรเจค" },
              ].map((r) => (
                <label className="role-opt" key={r.key}>
                  <input
                    type="radio"
                    name="role"
                    value={r.key}
                    defaultChecked={user.role === r.key}
                  />
                  <span>
                    <strong>{r.label}</strong>
                    <em>{r.note}</em>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="field-row">
            <label className="field">
              <span className="field-label">สายที่ถนัด</span>
              <select name="track" defaultValue={user.track}>
                <option value="">ไม่ระบุ</option>
                {TRACKS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">อายุ</span>
              <input
                name="age"
                type="number"
                min={0}
                max={100}
                defaultValue={user.age || ""}
                placeholder="ไม่ระบุ"
              />
            </label>
          </div>

          <label className="field">
            <span className="field-label">ประวัติย่อ</span>
            <textarea name="bio" rows={3} maxLength={400} defaultValue={user.bio} />
          </label>

          <div className="field-row">
            <label className="field">
              <span className="field-label">อีเมล</span>
              <input
                name="email"
                type="email"
                defaultValue={user.email}
                placeholder="you@email.com"
                readOnly={user.socialGoogle}
              />
              <span className="field-note">{emailStatusNote}</span>
            </label>
            <label className="field">
              <span className="field-label">เบอร์โทร</span>
              <input name="phone" defaultValue={user.phone} placeholder="08x-xxx-xxxx" />
            </label>
          </div>

          <div className="field-row">
            <label className="field">
              <span className="field-label">ทักษะ (คั่นด้วย comma)</span>
              <input name="skills" defaultValue={user.skills.join(", ")} />
            </label>
            <label className="field">
              <span className="field-label">เว็บไซต์ / ลิงก์ติดต่อ</span>
              <input name="website" defaultValue={user.links[0]?.href ?? ""} placeholder="https://" />
            </label>
          </div>

          <div className="form-actions">
            <button className="btn primary form-submit" type="submit">
              บันทึกโปรไฟล์
            </button>
            <Link className="btn soft" href={`/u/${user.username}`}>
              ดูโปรไฟล์
            </Link>
          </div>
        </form>
      </section>

      {/* ---------------- 2. ACCOUNT ---------------- */}
      <section className="panel settings-sec" id="account">
        <div className="settings-head">
          <h2>บัญชีและความปลอดภัย</h2>
          <p>รหัสผ่าน การเชื่อมต่อบัญชี และการยืนยันตัวตนสองชั้น</p>
        </div>
        {saved === "security" && <div className="alert ok">{MESSAGES.security}</div>}
        {error && ["short", "mismatch", "long", "wrongpass"].includes(error) && ERRORS[error] && (
          <div className="alert bad">{ERRORS[error]}</div>
        )}

        <form className="form" action={updatePasswordAction}>
          <div className="field-row">
            <label className="field">
              <span className="field-label">
                รหัสผ่านปัจจุบัน
              </span>
              <PasswordInput
                name="current"
                autoComplete="current-password"
                required
              />
            </label>
            <label className="field">
              <span className="field-label">รหัสผ่านใหม่</span>
              <PasswordInput name="next" autoComplete="new-password" minLength={8} required />
              <span className="field-note">ยาวอย่างน้อย 8 ตัวอักษร และพิมพ์ให้ตรงกันทั้งสองช่อง</span>
            </label>
            <label className="field">
              <span className="field-label">ยืนยันรหัสผ่านใหม่</span>
              <PasswordInput name="confirm" autoComplete="new-password" minLength={8} required />
            </label>
          </div>
          <button className="btn primary form-submit" type="submit">
            เปลี่ยนรหัสผ่าน
          </button>
        </form>

        <div className="conduct-box">
          <span>คะแนนความประพฤติ</span>
          <b>{user.conduct} / 100</b>
          {user.banned ? (
            <em className="bad">บัญชีถูกระงับการใช้งาน</em>
          ) : (
            <em>รายงานจะถูกส่งให้ผู้ดูแลตรวจก่อน — ถ้าผู้ดูแลยืนยันจนคะแนนต่ำกว่า 50 บัญชีจะถูกระงับ</em>
          )}
        </div>

        <div className="settings-div" />

        <form className="form" action={updateSecurityAction}>
          <div className="toggle-row">
            <div>
              <strong>เชื่อมต่อ Google</strong>
              <p>ใช้เข้าสู่ระบบด้วยบัญชี Google</p>
            </div>
            <label className="switch">
              <input type="checkbox" name="google" defaultChecked={user.socialGoogle} />
              <span />
            </label>
          </div>

          <button className="btn primary form-submit" type="submit">
            บันทึกความปลอดภัย
          </button>
        </form>
      </section>

      {/* ---------------- 3. NOTIFICATIONS ---------------- */}
      <section className="panel settings-sec" id="notifications">
        <div className="settings-head">
          <h2>การแจ้งเตือน</h2>
          <p>เลือกช่องทางที่ต้องการรับแจ้งเตือน</p>
        </div>
        {saved === "notifications" && <div className="alert ok">{MESSAGES.notifications}</div>}

        <form className="form" action={updateNotificationsAction}>
          <div className="toggle-row">
            <div>
              <strong>อีเมล</strong>
              <p>สรุปกิจกรรมรายวันและเมื่อมีคนคอมเมนต์</p>
            </div>
            <label className="switch">
              <input type="checkbox" name="email" defaultChecked={user.notifyEmail} />
              <span />
            </label>
          </div>

          <div className="toggle-row">
            <div>
              <strong>ระบบ</strong>
              <p>แจ้งเตือนในหน้าเว็บ (กระดิ่ง)</p>
            </div>
            <label className="switch">
              <input type="checkbox" name="system" defaultChecked={user.notifySystem} />
              <span />
            </label>
          </div>

          <div className="toggle-row">
            <div>
              <strong>แอป / แชท</strong>
              <p>แจ้งเมื่อมีข้อความใหม่</p>
            </div>
            <label className="switch">
              <input type="checkbox" name="app" defaultChecked={user.notifyApp} />
              <span />
            </label>
          </div>

          <button className="btn primary form-submit" type="submit">
            บันทึกการแจ้งเตือน
          </button>
        </form>
      </section>

      {/* ---------------- 4. APPEARANCE ---------------- */}
      <section className="panel settings-sec" id="appearance">
        <div className="settings-head">
          <h2>การแสดงผลและภาษา</h2>
          <p>ภาษา และเขตเวลา (ธีมสว่าง/มืดเปลี่ยนได้จากปุ่มมุมขวาบนของเว็บ)</p>
        </div>
        {saved === "appearance" && <div className="alert ok">{MESSAGES.appearance}</div>}

        <form className="form" action={updateAppearanceAction}>

          <div className="field-row">
            <label className="field">
              <span className="field-label">ภาษา</span>
              <select name="lang" defaultValue={user.lang}>
                <option value="th">ไทย</option>
                <option value="en">English (ยังไม่ครบ)</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">เขตเวลา</span>
              <select name="timezone" defaultValue={user.timezone}>
                {TZ.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button className="btn primary form-submit" type="submit">
            บันทึกการแสดงผล
          </button>
        </form>
      </section>

      {/* ---------------- 5. PRIVACY ---------------- */}
      <section className="panel settings-sec" id="privacy">
        <div className="settings-head">
          <h2>ความเป็นส่วนตัว</h2>
          <p>การมองเห็นโปรไฟล์และคุกกี้</p>
        </div>
        {saved === "privacy" && <div className="alert ok">{MESSAGES.privacy}</div>}

        <form className="form" action={updatePrivacyAction}>
          <div className="field">
            <span className="field-label">ใครเห็นโปรไฟล์และผลงานของคุณ</span>
            <div className="radio-col">
              {[
                { key: "public", label: "ทุกคน", note: "ใครก็เปิดดูได้" },
                { key: "followers", label: "เฉพาะผู้ติดตาม", note: "ต้องกดติดตามก่อน" },
                { key: "private", label: "เฉพาะฉัน", note: "ซ่อนจากทุกคน" },
              ].map((v) => (
                <label className="radio-row" key={v.key}>
                  <input
                    type="radio"
                    name="visibility"
                    value={v.key}
                    defaultChecked={user.visibility === v.key}
                  />
                  <span>
                    <strong>{v.label}</strong>
                    <em>{v.note}</em>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="toggle-row">
            <div>
              <strong>คุกกี้เพื่อการวิเคราะห์</strong>
              <p>ช่วยให้เรารู้ว่าหน้าไหนมีคนใช้มาก</p>
            </div>
            <label className="switch">
              <input type="checkbox" name="cookies" defaultChecked={user.cookiesOk} />
              <span />
            </label>
          </div>

          <button className="btn primary form-submit" type="submit">
            บันทึกความเป็นส่วนตัว
          </button>
        </form>
      </section>

      {/* ---------------- 6. DANGER ZONE ---------------- */}
      <section className="panel settings-sec danger-card" id="danger">
        <div className="settings-head">
          <h2>พื้นที่อันตราย</h2>
          <p>การกระทำนี้ลบข้อมูลทั้งหมดแบบถาวรและกู้คืนไม่ได้</p>
        </div>
        {error && ["confirm", "wrongpass"].includes(error) && ERRORS[error] && (
          <div className="alert bad">{ERRORS[error]}</div>
        )}
        <div className="danger-zone">
          <div>
            <strong>ลบบัญชีถาวร</strong>
            <p>
              ลบโปรไฟล์ ผลงาน คอมเมนต์ และข้อความทั้งหมด — กู้คืนไม่ได้
              พิมพ์ชื่อผู้ใช้ <code>{user.username}</code> เพื่อยืนยัน
            </p>
          </div>
          <form action={deleteAccountAction} className="danger-form">
            <input name="confirm" aria-label="ยืนยันชื่อผู้ใช้" placeholder={user.username} autoComplete="off" required />
            <label>รหัสผ่านปัจจุบัน<PasswordInput name="password" autoComplete="current-password" required /></label>
            <button className="btn danger" type="submit">
              ลบบัญชี
            </button>
          </form>
        </div>
      </section>

      <p className="page-sub" style={{ marginTop: 22 }}>
        <Link href="/login">สลับบัญชี</Link> ·{" "}
        <Link href={`/u/${user.username}`}>กลับไปที่โปรไฟล์</Link>
      </p>
    </main>
  );
}
