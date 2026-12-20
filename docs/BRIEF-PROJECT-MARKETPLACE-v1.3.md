# SPEC — แพลตฟอร์มโชว์ผลงานนักพัฒนา + ค้นหาโปรเจคแก้ปัญหา

| | |
|:--|:--|
| **เวอร์ชัน** | v1.3 — ล็อกครบทุกข้อ พร้อมลงมือ |
| **วันที่** | 2026-12-05 |
| **Owner** | Dr.solodev |
| **Facilitator** | CEO (หนุมาน) |
| **ชื่อแบรนด์** | **ศิลนคร** |
| **สถานะ** | 🟢 พร้อมสร้าง — **ห้ามลงมือจน Owner สั่ง "ลงมือ"** |

---

## 1. วิสัยทัศน์

> **ที่ที่นักพัฒนาเอาโปรเจคมาโชว์ และคนทั่วไปเข้ามาหาโปรเจคที่แก้ปัญหาของเขาได้**

เว็บนี้ทำสองหน้าที่พร้อมกัน:
- **P1 — โชว์ผลงาน**: นักพัฒนามีหน้าร้านของตัวเอง มีคนเห็นผลงาน มีคนกดใจ มีคนคอมเมนต์
- **P2 — แก้ปัญหา**: คนทั่วไปพิมพ์ปัญหาที่มี แล้วเจอเครื่องมือที่ใช้ได้ทันที

## 2. ปัญหา

**คนทั่วไป:** โปรเจคดี ๆ ถูกเก็บใน GitHub ซึ่งเข้าถึงยาก ไม่รู้จัก → ต้องไปจ่ายเงินซื้อเครื่องมือเชิงพาณิชย์ทั้งที่มีของฟรี/ดีกว่าอยู่แล้ว
_ตัวอย่างจริง:_ ช่วงสอบ เพื่อนต้องเสียเงินซื้อเครื่องมือติว (Cell 3D) ทั้งที่โปรเจคที่คนทำไว้แล้วอาจทำได้เท่ากัน

**นักพัฒนา:** ไม่มีที่ลงผลงาน ไม่มีคนเห็น ไม่มีการยอมรับ ไม่มีพื้นที่แลกเปลี่ยนความคิด

## 3. Positioning

| มิติ | GitHub | nudlen.com | **เรา** |
|:--|:--|:--|:--|
| คนทั่วไปเข้าใจ | ❌ | ✅ | ✅ |
| ค้นด้วย "ปัญหา" | ❌ | ❌ | ✅ |
| โปรไฟล์นักพัฒนา | ✅ (dry) | ❌ | ✅ (สวย + มีชีวิต) |
| Like / Comment / Follow | ✅ | ❌ | ✅ |
| เนื้อหาขึ้นเองได้ | ✅ | ❌ (สแกน) | ✅ |
| หลายประเภท (web/app/repo/game) | ✅ | บางส่วน | ✅ |

**คู่แข่งทางอ้อม:** nudlen.com, buildwithai.dataechooo.com, Product Hunt, Behance, GitHub Trending

## 4. Decisions Log

### 4.1 Owner Decisions (ยืนยันแล้ว)

| # | เรื่อง | ข้อสรุป |
|:-:|:--|:--|
| O1 | MVP scope | Directory + โซเชียล (ไม่มีระบบจ่ายเงิน) |
| O2 | รายได้ | ยังไม่มีใน MVP |
| O3 | Supply | dev สมัครเอง + Owner หาชุดแรกเอง |
| O4 | Stack | Next.js + Vercel + **Supabase** |
| O5 | โปรไฟล์ | มีหน้าโปรไฟล์นักพัฒนาแยก |
| O6 | ประเภทโปรเจค | **ทุกอย่าง ไม่จำกัด** |
| O7 | รูปแบบโปรเจค | รองรับหลายแบบ (live / repo / download / store) |
| O8 | การขึ้นเว็บ | ขึ้นได้เลย + report + admin ซ่อน |
| O9 | ยืนยันตัวตน | Google (Gmail) ผ่าน Supabase |
| O10 | หน้าแรก | โชว์ผลงานเด่นก่อน |
| O11 | โซเชียล | Like + Comment + Follow (เห็นฟีดกันได้แม้ไม่ follow) |
| O12 | ผลงานเด่น | เรียงตามยอดนิยม |
| O13 | แลกเปลี่ยนความคิด | คอมเมนต์ใต้โปรเจค + ฟีดกลาง |
| O14 | ฟีดกลาง | **เฉพาะโปรเจค** (ไม่มีโพสต์ข้อความล้วน) |
| O15 | แจ้งเตือน | In-app อย่างเดียว (ไม่มี email) |
| O16 | ภาษา | **สองภาษา ไทย/อังกฤษ** |

### 4.2 CEO Decisions (L3–L4 — ตัดสินเอง)

| # | เรื่อง | ข้อสรุป | เหตุผล |
|:-:|:--|:--|:--|
| C1 | Taxonomy | **Tag หลายมิติ** (category / problem / tech) ไม่ใช่ tree แข็ง | รับ "ทุกอย่าง" ไม่ได้ด้วยต้นไม้ |
| C2 | สถานะโปรเจค | idea / building / live / archived | นักพัฒนาอยากโชว์ของที่ยังไม่เสร็จ |
| C3 | กันซ้ำ | unique ที่ canonical URL | กันคนโพสต์ซ้ำ |
| C4 | คอมเมนต์ | flat + reply 1 ชั้น | ลด complexity |
| C5 | คนดู | **ดูได้ไม่ต้อง login** — like/comment/follow/post ต้อง login | ลดกำแพงเข้าชม |
| C6 | Rate limit | โพสต์ ≤ 3 โปรเจค/วัน/คน, คอมเมนต์ ≤ 20/วัน | กัน spam เบื้องต้น |
| C7 | Admin | role flag ใน profiles + หน้า /admin | ง่าย ไม่ต้องมีระบบ role ซับซ้อน |
| C8 | Search | pg_trgm + ILIKE + synonym table (ไม่ใช้ tsvector) | ภาษาไทยไม่มี word boundary |
| C9 | PDPA | ต้องมี Privacy Policy + Terms + ช่องติดต่อผู้ดูแล | เก็บ email/ข้อมูลส่วนตัว = เข้าเกณฑ์ PDPA |
| C10 | Mobile | Responsive web เท่านั้น | ลด scope |

## 5. ผู้ใช้ & งานที่ต้องทำได้ (Jobs To Be Done)

| Persona | อยากทำอะไร | ต้องได้อะไรจากเว็บ |
|:--|:--|:--|
| **คนทั่วไป** (นักเรียน, เจ้าของร้าน, ฟรีแลนซ์) | "มีปัญหานี้ ใครทำอะไรไว้แล้วบ้าง" | ค้นเจอ + ลองใช้ได้ทันที ไม่ต้องสมัคร |
| **นักพัฒนา** | "อยากให้คนเห็นผลงาน" | โปรไฟล์ + ลงผลงาน + ดูยอด |
| **นักพัฒนา** | "อยากรู้ว่าคนคิดยังไงกับงานเรา" | like + คอมเมนต์ + แจ้งเตือน |
| **นักพัฒนา** | "อยากตามคนที่งานดี" | follow + ฟีด |

## 6. ขอบเขต MVP

### 6.1 หน้าจอ (9 หน้า)

| # | Path | หน้าที่ | ต้อง login |
|:-:|:--|:--|:-:|
| 1 | `/` | หน้าแรก: ช่องค้นหา + ผลงานเด่น (ยอดนิยม) + tag ยอดนิยม | ❌ |
| 2 | `/explore` | ค้นหา + กรอง (หมวด / สถานะ / แพลตฟอร์ม / tech) | ❌ |
| 3 | `/p/[slug]` | หน้าโปรเจค: ปัญหาที่แก้, ภาพ, ปุ่มลองใช้, like, คอมเมนต์, ผู้สร้าง | ❌ ดูได้ |
| 4 | `/u/[username]` | โปรไฟล์นักพัฒนา: bio, ทักษะ, ลิงก์, โปรเจคทั้งหมด, follow | ❌ ดูได้ |
| 5 | `/feed` | ฟีดโปรเจคใหม่ + จากคนที่ follow | ✅ |
| 6 | `/new` | ฟอร์มลงโปรเจค | ✅ |
| 7 | `/me` | โปรเจคของฉัน + แก้ไข/ลบ | ✅ |
| 8 | `/notifications` | กระดิ่งแจ้งเตือน | ✅ |
| 9 | `/admin` | คิว report, ซ่อน/คืน, ตั้ง tag, feature | ✅ (admin) |

### 6.2 ฟีเจอร์

**Must have**
- Login Google (Supabase Auth)
- โปรไฟล์: ชื่อ, username, รูป, bio, ทักษะ, ลิงก์ติดต่อ
- ลงโปรเจค (multi-link, หลายภาพ, tech stack, tags, status)
- หน้าโปรเจค + ปุ่ม "ลองใช้เลย"
- Like / Unlike (optimistic UI)
- Comment + reply 1 ชั้น
- Follow / Unfollow
- ฟีดกลาง (โปรเจคใหม่ + ยอดนิยม)
- ค้นหา + กรอง + synonym
- แจ้งเตือน in-app (like/comment/follow)
- Report + admin ซ่อน
- i18n ไทย/อังกฤษ
- Responsive

**Nice to have (ถ้ามีเวลา)**
- Share ไป Facebook/X/LINE
- "โปรเจคใกล้เคียง"
- สถิติผู้สร้าง (ยอดวิวรวม)
- OG image อัตโนมัติ

**ห้ามทำใน MVP**
- ❌ ระบบจ่ายเงิน / commission / escrow
- ❌ โพสต์ข้อความล้วน (ไม่ใช่ project)
- ❌ Direct message
- ❌ Mobile app native
- ❌ Ranking algorithm ซับซ้อน / ML
- ❌ Scraping ข้อมูลจากที่อื่น
- ❌ Video upload (ให้ใส่ลิงก์ YouTube แทน)

## 7. Data Model (Supabase / Postgres)

```sql
profiles (
  id uuid PK references auth.users,
  username text unique not null,
  display_name text,
  avatar_url text,
  bio text,
  skills text[],
  links jsonb,              -- {github, website, x, line, email}
  role text default 'user', -- user | admin
  created_at timestamptz
)

projects (
  id uuid PK,
  slug text unique,
  author_id uuid references profiles,
  title text not null,
  tagline text,             -- 1 บรรทัด
  description text,         -- markdown
  problem_statement text,   -- "แก้ปัญหาอะไร" ← หัวใจของ P2
  status text,              -- idea | building | live | archived
  cover_url text,
  screenshots text[],
  tech_stack text[],
  canonical_url text unique,-- กันซ้ำ
  like_count int default 0,
  comment_count int default 0,
  view_count int default 0,
  hidden boolean default false,
  hidden_reason text,
  published_at timestamptz
)

project_links (             -- รองรับหลายแบบ
  id uuid PK,
  project_id uuid,
  kind text,                -- live | repo | download | store | demo
  url text not null,
  label text,
  sort_order int
)

tags (
  id uuid PK,
  slug text unique,
  label_th text,
  label_en text,
  kind text                 -- category | problem | tech
)

project_tags (project_id, tag_id)  PK(project_id, tag_id)

tag_synonyms (              -- "ติว" → "study"
  term text,
  tag_id uuid
)

likes (user_id, project_id) PK(user_id, project_id)
comments (id, project_id, user_id, parent_id, body, hidden, created_at)
follows (follower_id, following_id) PK(follower_id, following_id)
reports (id, target_type, target_id, reporter_id, reason, status, created_at)
notifications (id, user_id, type, actor_id, project_id, comment_id, read_at, created_at)
```

**RLS:** อ่านสาธารณะเฉพาะ `hidden = false` · เขียนได้เฉพาะเจ้าของ · admin ผ่าน service role

## 8. Search Strategy

ปัญหาหลัก: **ภาษาไทยไม่มี word boundary → `tsvector` ใช้ไม่ได้**

```
ค้นหา = (pg_trgm similarity บน title, tagline, problem_statement)
       + (ILIKE %query%)
       + (tag ที่ map จาก tag_synonyms)
       + (popularity tie-break)
```

- สร้าง index: `GIN (title gin_trgm_ops)`, `GIN (problem_statement gin_trgm_ops)`
- `tag_synonyms` = ตารางคำพ้อง เช่น `ติว, สอบ, อ่านหนังสือ → study`
- ถ้ารายการ < 2,000 ใช้ client-side Fuse.js เสริมได้

## 9. Popularity Score

```sql
-- Hacker News style time decay
score = (like_count * 3 + comment_count * 2 + view_count * 0.1)
        / pow(extract(epoch from (now() - published_at))/3600 + 2, 1.5)
```

## 10. Moderation & Safety

| เรื่อง | มาตรการ |
|:--|:--|
| Spam | rate limit (C6) + email verified + report |
| ขโมยผลงาน | Google login เท่านั้น + report + admin ซ่อน · **รับความเสี่ยงนี้ใน MVP** |
| เนื้อหาผิดกฎหมาย | Terms + report + admin ซ่อน + takedown ภายใน 24 ชม. |
| ลิงก์อันตราย | แสดง interstitial ก่อนออกนอกเว็บ (ถ้ามีเวลา) |
| PDPA | Privacy Policy, Terms, ช่องติดต่อ, ลบข้อมูลตามคำขอ |
| ฟีด | ไม่มีโพสต์ข้อความล้วน → ลด surface ของ hate speech มาก |

## 11. Tech Stack

| ชั้น | เลือก | เหตุผล |
|:--|:--|:--|
| Framework | Next.js 15 (App Router) + TypeScript | มาตรฐาน, SEO ดี, Vercel |
| UI | Tailwind + shadcn/ui | เร็ว, สวย, ปรับได้ |
| DB/Auth/Storage | **Supabase** | Postgres + Auth + Storage + Realtime ในที่เดียว |
| ORM | Drizzle หรือ Supabase client | ให้ Architect เลือก |
| i18n | next-intl (`/th`, `/en`) | มาตรฐาน |
| Deploy | Vercel + Supabase (free tier ก่อน) | งบศูนย์ |
| Analytics | Vercel Analytics หรือ Plausible | เบา |

## 12. Roadmap (ประมาณ)

| Sprint | งาน | ผลลัพธ์ |
|:--|:--|:--|
| 1 | Auth + profiles + project CRUD + หน้าโปรเจค | ลงของได้ ดูได้ |
| 2 | Home + explore + search + tags | หาของเจอ |
| 3 | Like + comment + follow + notification + feed | มีปฏิสัมพันธ์ |
| 4 | Report + admin + i18n + OG/polish | เปิดใช้ได้จริง |
| — | Seed 100 โปรเจค (Owner) | **คอขวดจริง** |

## 13. ตัวชี้วัดความสำเร็จ

| ตัวชี้วัด | 30 วัน | 90 วัน |
|:--|:--|:--|
| โปรเจค | 50 | 150 |
| นักพัฒนาที่ลงผลงาน | 30 | 80 |
| ผู้ใช้ไม่ซ้ำ/เดือน | 200 | 1,000 |
| Search → คลิกโปรเจค | ≥ 30% | ≥ 40% |
| กลับมาใช้ซ้ำ (weekly) | — | ≥ 15% |
| like ต่อโปรเจค (เฉลี่ย) | ≥ 3 | ≥ 8 |

## 14. ความเสี่ยง

| # | ความเสี่ยง | ระดับ | ทางรับมือ |
|:-:|:--|:--:|:--|
| R1 | **Cold start** — ไม่มีของ ไม่มีคน | 🔴 สูง | Owner seed 100 ชิ้นก่อน launch |
| R2 | Scope creep (โซเชียล + directory + portfolio) | 🔴 สูง | ล็อก MVP ตาม §6.2 |
| R3 | ภาระ moderation | 🟡 กลาง | ไม่มีโพสต์ข้อความ + report + admin |
| R4 | ขโมยผลงาน (Gmail อย่างเดียว) | 🟡 กลาง | ยอมรับใน MVP + badge ยืนยันภายหลัง |
| R5 | ค้นภาษาไทยไม่แม่น | 🟡 กลาง | pg_trgm + synonyms + ทดสอบกับคำจริง |
| R6 | กฎหมาย (PDPA/คอมพิวเตอร์) | 🟡 กลาง | Terms + Privacy + takedown |
| R7 | ไม่มีใครกลับมา (one-visit) | 🟡 กลาง | follow + notification + ฟีด = retention |

## 15. คำตอบสุดท้าย (Owner ยืนยัน 2026-12-05)

| # | คำถาม | คำตอบ |
|:-:|:--|:--|
| A1 | ชื่อแบรนด์ | **ศิลนคร** |
| A2 | โดเมน | ยังไม่มี — ใช้ subdomain ฟรีของ Vercel ก่อน |
| A3 | งบ/เดือน | **0 บาท** — อยู่ใน free tier ทั้งหมด (Vercel + Supabase) |
| A4 | กำหนดเปิดตัว | ไม่มีเดดไลน์ |

**ผลกระทบจากงบ 0 บาท:**
- Supabase free: DB 500 MB, Storage 1 GB, egress 5 GB/เดือน → พอสำหรับ ~1,000 โปรเจค + รูปย่อ
- รูปต้องบีบอัดก่อนอัป (≤ 400 KB/ภาพ, WebP) ไม่งั้น storage หมดเร็ว
- ไม่มี custom domain → ใช้ `*.vercel.app` ไปก่อน (ย้ายทีหลังได้ ไม่กระทบโค้ด)

### สมมติฐานที่ผมใช้ (ทักได้ถ้าผิด)
> คนดูทั่วไป **ไม่ต้อง login** ก็เปิดดู/ค้นหาได้ — login เฉพาะตอน like / comment / follow / ลงโปรเจค

## 16. Next Steps (หลัง Owner สั่ง "ลงมือ")

1. `@product-produck` → PRD ละเอียด + user stories + acceptance criteria
2. `@architect-songsak` → schema จริง (SQL migration), RLS policies, search index
3. `@design-kreet` + `@ui-designer` → flow + 9 หน้าจอ
4. `@changful` → build Sprint 1–4
5. `@qa` → test + evidence
6. `@cmo-mark` → แผนหา 100 โปรเจค + launch

---

_อ้างอิง: `https://directory.nudlen.com/` — directory คู่แข่งทางอ้อม_
_ห้ามเริ่มสร้างจน Owner สั่ง "ลงมือ"_
