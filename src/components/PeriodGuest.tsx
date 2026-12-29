"use client";

import PeriodBoard, { type PeriodLog } from "@/components/PeriodBoard";
import { useDeviceList } from "@/components/useDeviceList";
import { isRealDay } from "@/lib/day";

const isLog = (x: unknown): x is PeriodLog => {
  const l = x as PeriodLog;
  return (
    Boolean(l) &&
    typeof l.id === "string" &&
    typeof l.start_date === "string" &&
    isRealDay(l.start_date) &&
    (!l.note || typeof l.note === "string")
  );
};

export default function PeriodGuest({ today }: { today: string }) {
  const [logs, save] = useDeviceList("lan-period", isLog);
  const sorted = [...logs].sort((a, b) => a.start_date.localeCompare(b.start_date));

  return (
    <PeriodBoard
      logs={sorted}
      today={today}
      add={(data) => {
        const start = String(data.get("start") ?? "");
        if (!isRealDay(start) || logs.some((l) => l.start_date === start)) return;
        save([...logs, { id: `${Date.now()}`, start_date: start, note: String(data.get("note") ?? "").trim().slice(0, 80) }]);
      }}
      remove={(data) => void save(logs.filter((l) => l.id !== data.get("id")))}
    />
  );
}
