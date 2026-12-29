"use client";

import StudyBoard, { type StudyTask } from "@/components/StudyBoard";
import { useDeviceList } from "@/components/useDeviceList";
import { isRealDay } from "@/lib/day";

const isTask = (x: unknown): x is StudyTask => {
  const t = x as StudyTask;
  return (
    Boolean(t) &&
    typeof t.id === "string" &&
    typeof t.title === "string" &&
    typeof t.minutes === "number" &&
    (!t.due || (typeof t.due === "string" && isRealDay(t.due))) &&
    (!t.subject || typeof t.subject === "string")
  );
};

export default function StudyGuest({ today }: { today: string }) {
  const [tasks, save] = useDeviceList("lan-study", isTask);
  const sorted = [...tasks].sort((a, b) => a.done - b.done || (a.due || "").localeCompare(b.due || ""));

  return (
    <StudyBoard
      tasks={sorted}
      today={today}
      add={(data) => {
        const title = String(data.get("title") ?? "").trim().slice(0, 120);
        if (!title) return;
        const due = String(data.get("due") ?? "");
        save([
          ...tasks,
          {
            id: `${Date.now()}`,
            title,
            subject: String(data.get("subject") ?? "").trim().slice(0, 40),
            due: isRealDay(due) ? due : "",
            minutes: Math.min(600, Math.max(5, Math.round(Number(data.get("minutes")) || 30))),
            done: 0,
          },
        ]);
      }}
      toggle={(data) => void save(tasks.map((t) => (t.id === data.get("id") ? { ...t, done: t.done ? 0 : 1 } : t)))}
      remove={(data) => void save(tasks.filter((t) => t.id !== data.get("id")))}
    />
  );
}
