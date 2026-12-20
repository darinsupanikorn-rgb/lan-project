"use client";

import { useState } from "react";

/**
 * ปุ่มอัปโหลดไฟล์แบบกำหนดเอง: แทนข้อความ "Choose File" เปล่า ๆ ของเบราว์เซอร์
 * ครอบ input[type=file] ที่ซ่อนไว้ (ชื่อฟิลด์/class เดิมคงอยู่) และแสดงชื่อไฟล์ที่เลือก
 */
export default function UploadField({
  name,
  accept,
  label,
}: {
  name: string;
  accept?: string;
  label: string;
}) {
  const [fileName, setFileName] = useState("");
  return (
    <span className="upload-row">
      <label className="btn upload-btn">
        {label}
        <input
          type="file"
          name={name}
          accept={accept}
          className="visually-hidden"
          onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")}
        />
      </label>
      <span className="upload-filename">
        {fileName || "ยังไม่ได้เลือกไฟล์"}
      </span>
    </span>
  );
}
