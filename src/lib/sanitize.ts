/**
 * ตัวกรองข้อความที่ผู้ใช้ส่งเข้าเซิร์ฟเวอร์ (UGC: แชท, คอมเมนต์, โปรเจค, โปรไฟล์, รีวิว, รายงาน)
 * และตรวจลายเซ็นไบต์จริงของไฟล์อัปโหลด (Magic Bytes) กันการปลอม Content-Type เช่น HTML/SVG เปลี่ยนนามสกุลเป็น .png
 */

// อักขระควบคุมที่ไม่มีเหตุผลในข้อความทั่วไป + Unicode Bidi Override ที่ใช้ปลอมนามสกุลไฟล์/ลิงก์ย้อนกลับ
const UNSAFE_CONTROL_AND_BIDI =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;

// กัน Zalgo / combining marks ซ้อนกันเกิน 4 ชั้นจนทำเลย์เอาต์หน้าแชทหรือการ์ดพัง
const EXCESS_COMBINING = /(\p{M}{4})\p{M}+/gu;

export function cleanUgcText(
  raw: unknown,
  maxLen: number,
  opts: { singleLine?: boolean } = {},
): string {
  if (raw === null || raw === undefined) return "";
  let s = String(raw).normalize("NFC");
  s = s.replace(/\r\n?/g, "\n");
  s = s.replace(UNSAFE_CONTROL_AND_BIDI, "");
  s = s.replace(EXCESS_COMBINING, "$1");
  if (opts.singleLine) {
    s = s.replace(/[\n\t]+/g, " ").replace(/ {2,}/g, " ");
  } else {
    // จำกัดบรรทัดว่างติดกันไม่เกิน 2 บรรทัด กันสแปมดันจอแชท/คอมเมนต์ยาวผิดปกติ
    s = s.replace(/\n{4,}/g, "\n\n\n");
  }
  return s.trim().slice(0, maxLen);
}

/**
 * ตรวจ Magic Bytes ของไฟล์รูปภาพ/วิดีโอก่อนรับขึ้น Storage
 * กันไฟล์ HTML / SVG / Script ที่ปลอม MIME header เป็น image/png
 */
export function hasValidMediaSignature(buf: Uint8Array, mime: string): boolean {
  if (buf.length < 12) return false;

  switch (mime) {
    case "image/png":
      return (
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
      );
    case "image/jpeg":
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case "image/gif":
      return (
        buf[0] === 0x47 &&
        buf[1] === 0x49 &&
        buf[2] === 0x46 &&
        buf[3] === 0x38 &&
        (buf[4] === 0x37 || buf[4] === 0x39) &&
        buf[5] === 0x61
      );
    case "image/webp":
      return (
        buf[0] === 0x52 &&
        buf[1] === 0x49 &&
        buf[2] === 0x46 &&
        buf[3] === 0x46 &&
        buf[8] === 0x57 &&
        buf[9] === 0x45 &&
        buf[10] === 0x42 &&
        buf[11] === 0x50
      );
    case "video/mp4":
      // ISO Base Media file format: bytes 4..7 === 'ftyp'
      return (
        buf[4] === 0x66 &&
        buf[5] === 0x74 &&
        buf[6] === 0x79 &&
        buf[7] === 0x70
      );
    case "video/webm":
      // Matroska / EBML header: 1A 45 DF A3
      return (
        buf[0] === 0x1a &&
        buf[1] === 0x45 &&
        buf[2] === 0xdf &&
        buf[3] === 0xa3
      );
    default:
      return false;
  }
}
