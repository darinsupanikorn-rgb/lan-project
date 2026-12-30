import GuestGate from "@/components/GuestGate";
import { cookies } from "next/headers";
import LangSwitch from "@/components/LangSwitch";
import Link from "@/components/Link";
import { LANG_COOKIE } from "@/i18n/core";
import PasswordInput from "@/components/PasswordInput";
import UploadField from "@/components/UploadField";
import {
  deleteAccountAction,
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
  pass_slow: "ลองรหัสผ่านหลายครั้งเกินไป — รอ 15 นาทีแล้วลองใหม่",
  confirm: "พิมพ์ชื่อผู้ใช้ไม่ตรง — ยังไม่ลบบัญชี",
  avatar: "รูปไม่ผ่าน — ต้องเป็น PNG/JPG/WebP/GIF และไม่เกิน 4 MB",
  upload_slow: "อัปโหลดรูปถี่เกินไป — กรุณารอสักครู่แล้วลองใหม่",
  username_format: "ชื่อผู้ใช้ต้องเป็น a–z, 0–9 หรือ _ ยาว 3–24 ตัว",
  username_taken: "ชื่อผู้ใช้นี้มีคนใช้แล้ว",
  username_cooldown: "เปลี่ยนชื่อผู้ใช้ได้เดือนละครั้ง",
  website: "ลิงก์เว็บไซต์ไม่ถูกต้อง ต้องขึ้นต้นด้วย https://",
  email: "ใช้อีเมลนี้ไม่ได้ ตรวจตัวสะกดหรือลองอีเมลอื่น",
};

const SECTIONS = [
  { key: "photo", label: "รูปโปรไฟล์และหน้าปก", note: "รูป สี และภาพหน้าปก" },
  { key: "profile", label: "ข้อมูลโปรไฟล์", note: "ชื่อ ประวัติย่อ และช่องทางติดต่อ" },
  { key: "account", label: "บัญชีและความปลอดภัย", note: "รหัสผ่านและบัญชี Google" },
  { key: "notifications", label: "การแจ้งเตือน", note: "อีเมล กระดิ่ง และแชท" },
  { key: "appearance", label: "ภาษาและเวลา", note: "ไทย / English และเขตเวลา" },
  { key: "privacy", label: "ความเป็นส่วนตัว", note: "ใครเห็นโปรไฟล์ของคุณ" },
  { key: "danger", label: "ลบบัญชี", note: "ลบข้อมูลทั้งหมดถาวร" },
] as const;

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ s?: string; saved?: string; error?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) return <GuestGate title="ตั้งค่า" text="แก้โปรไฟล์ ความเป็นส่วนตัว และการแจ้งเตือนของบัญชีคุณ" next="/settings" />;

  const { s, saved, error } = await searchParams;
  const section = SECTIONS.find((x) => x.key === s);
  if (!section) return <Menu username={user.username} isAdmin={await isAdminSessionUser(user)} />;
  const open = section.key;
  const lang = (await cookies()).get(LANG_COOKIE)?.value === "en" ? "en" : "th";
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

  const message = saved && Object.hasOwn(MESSAGES, saved) ? MESSAGES[saved] : "";
  const problem = error && Object.hasOwn(ERRORS, error) ? ERRORS[error] : "";
  // ฟอร์มโปรไฟล์บันทึกทุกช่องพร้อมกัน หน้าที่ไม่ได้แสดงช่องไหนต้องส่งค่าเดิมไปด้วย
  const carry = (values: Record<string, string | number>) =>
    Object.entries(values).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />);

  return (
    <main className="narrow set-page">
      <Link className="set-back" href="/settings">ตั้งค่า</Link>
      <h1 className="page-title">{section.label}</h1>
      {message && <div className="alert ok" role="status">{message}</div>}
      {problem && <div className="alert bad" role="alert">{problem}</div>}

      {open === "photo" && (
        <section id="photo">
          <form className="form" action={updateProfileSettingsAction}>
            {carry({
              section: "photo", name: user.name, username: user.username, bio: user.bio, email: user.email, phone: user.phone,
              skills: user.skills.join(", "), website: user.links[0]?.href ?? "", role: user.role, track: user.track, age: user.age || 0,
            })}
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
                <span className="field-note">สีปัจจุบัน — เลือกสีด้านล่างแล้วกดบันทึก</span>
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

            <button className="btn primary form-submit" type="submit">บันทึกรูป</button>
          </form>
        </section>
      )}

      {open === "profile" && (
        <section id="profile">
          <form className="form" action={updateProfileSettingsAction}>
            {carry({ section: "profile", avatar: currentAvatar })}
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
                <input name="email" type="email" defaultValue={user.email} placeholder="you@email.com" />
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
      )}

      {open === "account" && (
        <section id="account">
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
                <p>{user.socialGoogle ? "ใช้เข้าสู่ระบบด้วยบัญชี Google" : "เชื่อมให้เองเมื่อเข้าสู่ระบบด้วย Google ที่ใช้อีเมลเดียวกัน"}</p>
              </div>
              <label className="switch">
                <input type="checkbox" name="google" defaultChecked={user.socialGoogle} disabled={!user.socialGoogle} />
                <span />
              </label>
            </div>

            <button className="btn primary form-submit" type="submit">
              บันทึกความปลอดภัย
            </button>
          </form>
        </section>
      )}

      {open === "notifications" && (
        <section id="notifications">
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
      )}

      {open === "appearance" && (
        <section id="appearance">
          <div className="field">
            <span className="field-label">ภาษา</span>
            <LangSwitch lang={lang} signedIn />
          </div>

          <form className="form" action={updateAppearanceAction}>

            <div className="field-row">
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
      )}

      {open === "privacy" && (
        <section id="privacy">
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
      )}

      {open === "danger" && (
        <section id="danger">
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
      )}
    </main>
  );
}

function Menu({ username, isAdmin }: { username: string; isAdmin: boolean }) {
  return (
    <main className="narrow set-page">
      <h1 className="page-title">ตั้งค่า</h1>
      <nav className="set-menu" aria-label="หมวดการตั้งค่า">
        {isAdmin && (
          <Link href="/admin">
            <span><b>แดชบอร์ดแอดมิน</b><small>คิวตรวจโปรเจค ความคิดเห็น และผู้ใช้</small></span>
          </Link>
        )}
        {SECTIONS.map((x) => (
          <Link key={x.key} href={`/settings?s=${x.key}`} className={x.key === "danger" ? "danger" : undefined}>
            <span><b>{x.label}</b><small>{x.note}</small></span>
          </Link>
        ))}
      </nav>
      <p className="page-sub">
        <Link href="/login">สลับบัญชี</Link> · <Link href={`/u/${username}`}>กลับไปที่โปรไฟล์</Link>
      </p>
    </main>
  );
}
