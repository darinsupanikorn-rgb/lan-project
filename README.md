# ลานโปรเจค (Silanakhon)

ที่ที่นักพัฒนาเอาโปรเจคมาโชว์ และคนทั่วไปเข้ามาหาโปรเจคที่แก้ปัญหาของเขาได้

## สถานะ — ใช้งานได้จริง (local-first)

| ส่วน | สถานะ |
|:--|:--|
| UI 3 หน้าหลัก + 6 หน้าใหม่ | ✅ |
| **ฐานข้อมูลจริง (SQLite)** | ✅ `data/silanakhon.db` |
| **Login / session** | ชื่อผู้ใช้และรหัสผ่าน · เซสชันยกเลิกได้ |
| **Like** | ✅ บันทึกลง DB, optimistic UI |
| **Comment** | ✅ เขียน/ตอบกลับ/แสดงทันที |
| **Follow** | ✅ นับผู้ติดตามจริง |
| **แชท** | ✅ บทสนทนา + ส่งข้อความ + unread badge |
| **ลงโปรเจค** | ✅ ฟอร์มจริง → เข้าฐานข้อมูล |
| **แก้ไขโปรไฟล์** | ✅ ชื่อ/bio/ทักษะ/ลิงก์ |
| **ค้นหา** | ✅ title/tagline/problem/category/tech |
| **หมวดหมู่** | ✅ นับจริง + หน้า `/c/[category]` |
| **บันทึกไว้ / แจ้งเตือน** | ✅ คำนวณจาก activity จริง |
| Realtime chat | ⬜ ต้อง refresh |
| **ตั้งค่า 5 หมวด** | ✅ โปรไฟล์ · ความปลอดภัย · แจ้งเตือน · การแสดงผล · ความเป็นส่วนตัว |
| **อัปโหลดภาพปก / วิดีโอ** | ✅ ภาพ ≤4MB, วิดีโอ ≤12MB หรือลิงก์ YouTube |
| OAuth / อีเมล | ⬜ ใช้บัญชีทดลองก่อน |

## รัน

```bash
cd apps/silanakhon
npm install
npm run dev      # http://localhost:3000
```

```bash
npm run build && npm start
```

## สถาปัตยกรรม

```
Next.js 16 (App Router, RSC)
├── Server Components  → อ่านข้อมูลตรงจาก SQLite
├── Server Actions     → เขียนข้อมูล (like / comment / follow / post / chat)
└── Client Components  → เฉพาะที่เป็น interactive (optimistic UI)
```

- **ฐานข้อมูล:** `node:sqlite` (built-in Node 24) — ไม่ต้องติดตั้ง native module
- **Schema + seed:** `src/lib/db.ts` (สร้างตารางอัตโนมัติครั้งแรก)
- Authentication rollout and credential recovery are documented in [Authentication](docs/authentication.md).
- ไฟล์อัปโหลดใหม่เก็บใน `data/uploads/` ลิงก์ `/uploads/` ตรวจสิทธิ์ก่อนอ่านทั้งไฟล์ใหม่และไฟล์เดิมใน `public/uploads/`
- **Queries:** `src/lib/queries.ts` (ทุก query มี index รองรับ)

## หน้าเว็บ

| Path | หน้า |
|:--|:--|
| `/` | หน้าแรก — hero + ค้นหา + หมวด + ยอดนิยม + มาใหม่ |
| `/p/[slug]` | โปรเจค — like, คอมเมนต์, แชทกับเจ้าของ |
| `/u/[username]` | โปรไฟล์ — ของตัวเองเห็น “แก้ไขโปรไฟล์ / ลงโปรเจค” |
| `/search` | ค้นหา + เรียง |
| `/c/[category]` | หมวดหมู่ |
| `/login` | เข้าด้วยชื่อผู้ใช้และรหัสผ่าน |
| `/new` | ลงโปรเจค |
| `/settings` | แก้ไขโปรไฟล์ |
| `/chat`, `/chat/[username]` | แชท |
| `/saved` | โปรเจคที่กดถูกใจ |
| `/notifications` | แจ้งเตือน |
| `/help`, `/privacy` | เอกสาร |
| `/font-test` | หน้าเทียบฟอนต์ (dev only) |

## แผนรายได้

ดู `docs/REVENUE-PLAN.md` — ฟรีก่อน, เก็บเงินจาก Featured (เฟส 1) → Pro Pass ครั้งคราว (เฟส 2) → ส่วนแบ่งการขาย (เฟส 3)
**สถานะ: ยังไม่เริ่มเก็บเงิน**

## หมายเหตุ

- ข้อมูลเก็บในเครื่องล้วน — ลบ `data/` = รีเซ็ตทั้งหมด (seed ใหม่)
- ยังไม่มีระบบรูปภาพ: ภาพปกเป็น gradient + mockup ที่วาดด้วย CSS
- ก่อนเปิดจริง: OAuth, ที่เก็บรูป (Supabase Storage), PDPA, rate limit
# Math engine (Rust/WASM)

The deterministic arithmetic in `src/lib/mathQuestions.ts` calls a tiny Rust
WASM module; RNG consumption, question formatting, distractors, and JS sort
semantics remain in TypeScript for compatibility. The checked-in generated
`src/lib/math-engine/math-engine.wasm.base64.ts` lets normal Next.js builds run
without Rust installed. To regenerate it after editing Rust:

```sh
rustup target add wasm32-unknown-unknown
node scripts/build-math-wasm.mjs
cargo test --manifest-path src/lib/math-engine/Cargo.toml
```

The app initializes the WASM module once on the first question; no subprocess
or network request is used during gameplay.
