/**
 * Runtime guard ป้องกันไม่ให้โมดูลฝั่งเซิร์ฟเวอร์ (DB / Session / Storage)
 * ถูก import เข้าไปใน Browser Bundle โดยไม่ตั้งใจ
 */
if (typeof window !== "undefined") {
  throw new Error("Server-only module cannot be imported in a browser bundle.");
}

export {};
