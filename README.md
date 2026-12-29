# Lan Project (ลาน.)

พื้นที่รวมโปรเจคและเว็บแอปที่นักพัฒนาไทยสร้างขึ้น ค้นหาจากปัญหาจริง ทดลองเล่นในเว็บได้ทันที พร้อมระบบโปรไฟล์ รีโปรเจค คอมเมนต์ แชท มินิเกมประจำสัปดาห์ และผู้ช่วยค้นหาในเว็บ

---

## สถาปัตยกรรมและเทคโนโลยีหลัก

- **เฟรมเวิร์ก**: Next.js `16.5` (App Router, React `19.3`, TypeScript `5`, Tailwind CSS `4`)
- **ฐานข้อมูล**: Supabase PostgreSQL เชื่อมต่อจากฝั่งเซิร์ฟเวอร์ผ่าน `pg` (`Pool` รองรับ Transaction Pooler `:6543` และตรวจใบรับรอง `SUPABASE_DB_CA`)
  - ทุกตารางใน `public` ปิดสิทธิ์ `PUBLIC / anon / authenticated` และเปิด RLS เป็น Defense-in-Depth (`supabase/lockdown-app-tables.sql`)
  - ตารางเซสชันแยกอยู่ในสคีมาส่วนตัว `sila_private.sessions` (เก็บเฉพาะ SHA-256 hash ของคุกกี้ `sila_session` แบบ `httpOnly`)
- **พื้นที่เก็บไฟล์สื่อ**: Supabase Storage ไพรเวทบักเก็ต `media`
  - รองรับ Signed Upload URL สำหรับไฟล์ขนาดใหญ่ และเสิร์ฟผ่าน `/api/media/[...path]` ที่ตรวจสอบสิทธิ์การมองเห็นของเจ้าของไฟล์ก่อนส่งข้อมูล
  - บีบอัดรูปอัตโนมัติด้วย `sharp` ในโหมดที่ติดตั้งไว้ และจำกัดไฟล์ระบบใน `/uploads/*` ให้ตรงกับ `PACKAGED_UPLOAD_FILES`
- **การยืนยันตัวตนและความปลอดภัย**:
  - รหัสผ่านแฮชด้วย `scrypt` + `timingSafeEqual`
  - รองรับ Google OAuth และ GitHub OAuth
  - Rate Limit ระดับฐานข้อมูล (`login_attempts` + PostgreSQL Advisory Locks) สำหรับล็อกอิน สมัครสมาชิก ลืม/ตั้งรหัสผ่านใหม่ แชท คอมเมนต์ และอัปโหลด
- **อีเมล & งานเบื้องหลัง (Cron)**:
  - ส่งลิงก์ตั้งรหัสผ่านใหม่และสรุปการแจ้งเตือนรายวันผ่าน Resend API
  - งาน Cron ตรวจลิงก์เสียพร้อม Pin IP ป้องกัน DNS Rebinding และเก็บกวาดข้อมูลชั่วคราวที่หมดอายุอัตโนมัติ
- **เอนจินคณิตศาสตร์**: โมดูล Rust/WASM (`src/lib/math-engine`) สำหรับเกมแข่งขันคิดเลข

---

## การติดตั้งและรันบนเครื่อง (Local Development)

### 1. เตรียมความพร้อม
- Node.js `20.9+` (แนะนำ Node.js `22 LTS`)
- ฐานข้อมูล PostgreSQL หรือโปรเจค Supabase

### 2. ติดตั้งแพ็กเกจและตั้งค่า Environment
```bash
npm ci
cp .env.example .env.local
```
แก้ไขค่าใน `.env.local` อย่างน้อย `SUPABASE_DB_URL` และ `NEXT_PUBLIC_SITE_URL` (ดูคำอธิบายทุกตัวแปรใน [`.env.example`](./.env.example))

### 3. เตรียมโครงสร้างฐานข้อมูล (ครั้งแรก)
รันสคริปต์ SQL บนฐานข้อมูลตามลำดับ:
1. `supabase/schema.sql` — ตารางหลักและดัชนีทั้งหมด
2. `supabase/auth-sessions.sql` — สคีมาและตาราง `sila_private.sessions`
3. ไฟล์ migration ที่ขึ้นต้นด้วยวันที่ (`supabase/2026-12-*.sql`) ตามลำดับวันที่
4. `supabase/lockdown-app-tables.sql` — ปิดสิทธิ์ `anon` / `authenticated` บนทุกตารางของแอป

### 4. เริ่มเซิร์ฟเวอร์พัฒนา
```bash
npm run dev
```
เปิดเบราว์เซอร์ที่ `http://localhost:3000`

---

## คำสั่งตรวจสอบคุณภาพโค้ดและทดสอบ

| คำสั่ง | รายละเอียด |
| --- | --- |
| `npm run lint` | ตรวจ ESLint ทั้งโปรเจค |
| `npm run typecheck` | ตรวจชนิดข้อมูล TypeScript (`tsc --noEmit`) |
| `npm test` | รันชุดทดสอบอัตโนมัติ (`node --test tests/*.test.mjs`) ครอบคลุม SQL parser, Cron auth, SSRF/URL guards, Rate-limit math และ Schema lockdown parity |
| `npm run build` | สร้าง Production build ของ Next.js |

สคริปต์ QA เพิ่มเติมสำหรับยิงทดสอบกับเซิร์ฟเวอร์จำลองหรือฐานข้อมูลทดสอบอยู่ในโฟลเดอร์ `docs/qa/`

---

## งานเบื้องหลัง (Cron Endpoints)

ทุกเส้นทางภายใต้ `/api/cron/*` บังคับตรวจหัวข้อ `Authorization: Bearer <CRON_SECRET>` แบบ Constant-time (และปฏิเสธทันทีบน Production หากไม่ได้ตั้ง `CRON_SECRET`):

- `GET /api/cron/check-links` *(ตั้งเวลาไว้ใน `vercel.json` ทุกวัน 03:00 UTC)*:
  1. ลบข้อมูลชั่วคราวที่หมดอายุอัตโนมัติ (`sila_private.sessions`, `login_attempts`, `game_sessions`, `project_ping_dedupes`)
  2. ตรวจสอบสถานะลิงก์ `live` ของโปรเจคภายนอกโดย Pin IP ที่ผ่านการตรวจเครือข่ายสาธารณะแล้วในทุก Redirect hop
- `GET /api/cron/notify-digest` *(ตั้งเวลาทุกวัน 11:00 UTC)*: ส่งอีเมลสรุปการแจ้งเตือนรายวัน (รองรับ `?dry=1` สำหรับทดสอบโดยไม่ส่งจริง)
- `GET /api/cron/storage-gc`: ตรวจสอบไฟล์อัปโหลดกำพร้าใน Supabase Storage (ค่าเริ่มต้นเป็น `dry-run`; ลบจริงเฉพาะเมื่อระบุ `?apply=1` และจำนวนไม่เกิน `STORAGE_GC_MAX_DELETE`)

---

## โครงสร้างโฟลเดอร์สำคัญ

```text
src/
├── app/
│   ├── actions.ts                 # จุดรวม Server Actions ("use server") ที่ส่งต่อไปยัง src/lib/actions/*
│   ├── api/
│   │   ├── auth/                  # Google & GitHub OAuth routes
│   │   ├── cron/                  # check-links (+ DB cleanup), notify-digest, storage-gc
│   │   ├── game/                  # API สำหรับมินิเกมประจำสัปดาห์
│   │   └── media/[...path]/       # ตัวกลางตรวจสิทธิ์และเสิร์ฟไฟล์อัปโหลดจาก Storage / ดิสก์
│   └── ...                        # หน้าเพจ App Router (/, /apps, /p/[slug], /u/[username], /play/[slug], /settings, /admin, ...)
├── components/                    # UI Components ฝั่ง Server และ Client
├── lib/
│   ├── actions/                   # โลจิก Server Actions แยกตามโดเมน (auth, projects, social, games-ai, moderation, settings, uploads)
│   ├── queries/                   # คิวรีอ่านข้อมูลแยกตามโดเมน (shared, users, projects-core, home-feed, games-news, social, chat-ai)
│   ├── cleanup.ts                 # ลบข้อมูลเซสชันและตัวนับชั่วคราวที่หมดอายุ
│   ├── cron-auth.ts               # ตรวจ CRON_SECRET แบบ constant-time
│   ├── db.ts                      # PostgreSQL pool, transaction helper และ quote-aware SQL placeholder parser (toPg)
│   ├── links.ts                   # ตรวจ URL ปลอดภัยและบล็อก IP เครือข่ายภายใน (SSRF protection)
│   ├── rate-limit.ts              # นโยบายและสูตรคำนวณ Rate Limit / Exponential Backoff
│   ├── rate-limit-store.ts        # ตัวนับ Rate Limit แบบ Atomic บน PostgreSQL
│   ├── server-only.ts             # Runtime guard กันโมดูลเซิร์ฟเวอร์หลุดเข้า Browser bundle
│   ├── session.ts                 # จัดการคุกกี้เซสชันและการยืนยันรหัสผ่านด้วย scrypt
│   └── storage.ts                 # เชื่อมต่อ Supabase Storage REST API ด้วย Service Role Key
└── proxy.ts                       # บังคับ HTTPS บน Production และโหมด DEMO_LOCK
supabase/                          # สคริปต์ SQL schema, migrations และสคริปต์ปิดสิทธิ์ตาราง (lockdown)
tests/                             # ชุดทดสอบอัตโนมัติ (Node.js built-in test runner)
```
