import { redirect } from "next/navigation";
import OnboardingForm from "@/components/OnboardingForm";
import { getOnboarding } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "เริ่มต้นใช้งาน — Lan Project" };

export default async function WelcomePage() {
  const me = await getCurrentUser();
  if (!me) redirect("/login?next=/welcome");

  const initial = await getOnboarding(me.id);

  return (
    <main className="narrow welcome">
      <div className="welcome-head">
        <span className="welcome-eyebrow">Lan Project · เริ่มต้นใช้งาน</span>
        <h1>ทำความรู้จักกันหน่อย</h1>
        <p>ตอบ 3 ข้อสั้น ๆ เพื่อให้เราแนะนำโปรเจคที่ใช่ให้คุณ — ข้ามได้ทุกเมื่อ</p>
      </div>

      <OnboardingForm initial={initial} />
    </main>
  );
}
