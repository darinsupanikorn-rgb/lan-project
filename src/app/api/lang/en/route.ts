import english from "@/i18n/en.json";

/** พจนานุกรมอังกฤษสำหรับฝั่งเบราว์เซอร์ — layout เรียกเฉพาะคนที่เลือก English (?v= เปลี่ยนตามรุ่นที่ deploy) */
export const dynamic = "force-static";

export function GET() {
  return new Response(`window.__lanEn=${JSON.stringify(english)}`, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    },
  });
}
