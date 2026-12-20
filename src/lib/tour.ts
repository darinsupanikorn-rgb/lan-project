/** เหตุการณ์เปิดทัวร์นำทางจากที่อื่น (เช่น ปุ่ม ? บน topbar) */
export const TOUR_OPEN_EVENT = "sila:open-tour";

export function openTour() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(TOUR_OPEN_EVENT));
}
