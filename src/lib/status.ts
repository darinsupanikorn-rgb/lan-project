export const statusMeta: Record<
  "live" | "building" | "idea",
  { label: string; className: string; th: string }
> = {
  live: { label: "● LIVE", className: "live", th: "● ใช้งานได้แล้ว" },
  building: { label: "◐ BUILDING", className: "build", th: "◐ กำลังพัฒนา" },
  idea: { label: "○ IDEA", className: "idea", th: "○ แนวคิด" },
};
