/**
 * LogoMark — อักษร "ล" สไตล์ลายเส้นหนา (แทนโลโก้เดิมที่ใช้ "ศ")
 */
export default function LogoMark({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      strokeWidth="4.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <ellipse cx="16.5" cy="13" rx="7" ry="8.2" />
      <path d="M9.5 13.4V28.6c0 4.2 3.6 5.6 8.4 3.9" />
    </svg>
  );
}
