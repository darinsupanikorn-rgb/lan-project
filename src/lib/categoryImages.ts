/** ภาพประจำหมวด (ใช้บนการ์ดหมวดหมู่) */
export const CATEGORY_IMAGES: Record<string, string> = {
  การศึกษา: "/uploads/category-education-v2.webp",
  ธุรกิจ: "/uploads/category-business-v2.webp",
  การเงิน: "/uploads/category-finance-v2.webp",
  เครื่องมือ: "/uploads/category-tools-v2.webp",
  เกม: "/uploads/category-game-v2.webp",
  สุขภาพ: "/uploads/category-health-v2.webp",
  ครีเอทีฟ: "/uploads/category-creative-v2.webp",
  ท่องเที่ยว: "/uploads/meta-travel.webp",
  ดนตรี: "/uploads/category-music-v2.webp",
};

/** ไฟล์ภาพหมวดหมู่/เมตาดาต้าที่แพ็กมากับระบบใน public/uploads/ */
export const META_UPLOAD_FILES = [
  "meta-creative.webp",
  "meta-edu.webp",
  "meta-game.webp",
  "meta-health.webp",
  "meta-money.webp",
  "meta-music.webp",
  "meta-tools.webp",
  "meta-travel.webp",
] as const;

export const PACKAGED_UPLOAD_FILES: readonly string[] = Array.from(
  new Set([
    ...Object.values(CATEGORY_IMAGES).map((u) => u.replace(/^\/uploads\//, "")),
    ...META_UPLOAD_FILES,
  ]),
).sort();

export function isPackagedUploadFile(name: string): boolean {
  return PACKAGED_UPLOAD_FILES.includes(name);
}
