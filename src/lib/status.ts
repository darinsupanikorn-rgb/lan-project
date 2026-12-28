export const statusMeta: Record<
  "live" | "building" | "idea",
  { label: string; className: string; th: string }
> = {
  live: { label: "ใช้งานได้", className: "live", th: "● ใช้งานได้แล้ว" },
  building: { label: "กำลังพัฒนา", className: "build", th: "◐ กำลังพัฒนา" },
  idea: { label: "ไอเดีย", className: "idea", th: "○ แนวคิด" },
};
