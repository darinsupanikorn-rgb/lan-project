-- 2026-12-19: rr_rooms.created_by — เจ้าของห้องซ้อม (ปิด IDOR: ใครก็แก้/ลบห้องคนอื่นได้)
-- รันบน DB จริงก่อน deploy โค้ดที่ใช้คอลัมน์นี้
ALTER TABLE public.rr_rooms
  ADD COLUMN IF NOT EXISTS created_by text REFERENCES public.users (id) ON DELETE SET NULL;
