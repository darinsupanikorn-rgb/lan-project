import LogoMark from "@/components/LogoMark";

export type MascotKind = "girl" | "boy";

const LABEL: Record<MascotKind, string> = {
  girl: "มาสคอตฝั่งคนดู",
  boy: "มาสคอตฝั่งนักพัฒนา",
};

/**
 * มาสคอตคู่หูของ Lan Project
 * ยังไม่มีไฟล์ art จริงใน public/mascots → แสดงป้ายโลโก้ "ล" แบบวาดเส้นแทน
 * (ไม่ยิง request ไปยังไฟล์ที่ไม่มี เพื่อไม่ให้เกิด broken image หรือ console error)
 */
export default function Mascot({ kind, size = 96, className }: {
  kind: MascotKind;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={`mascot mascot-fallback is-${kind} ${className ?? ""}`}
      data-kind={kind}
      style={{ width: size, height: size }}
      role="img"
      aria-label={LABEL[kind]}
    >
      <span className="mascot-mark" aria-hidden="true">
        <LogoMark size={Math.max(18, Math.round(size * 0.4))} />
      </span>
    </span>
  );
}
