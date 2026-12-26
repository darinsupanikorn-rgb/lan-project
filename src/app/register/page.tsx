import AuthFrame from "@/components/AuthFrame";
import RegisterForm from "@/components/RegisterForm";
import { githubConfigured } from "@/lib/github-oauth";

export const metadata = { title: "สมัครสมาชิก — Lan Project" };

export default async function RegisterPage({ searchParams }: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return <AuthFrame
    mode="register"
    title="สร้างบัญชีใหม่"
    subtitle="เริ่มต้น space ของคุณบน Lan Project"
    next={next}
  >
    <RegisterForm githubHref={githubConfigured() ? "/api/auth/github" : null} next={next} />
  </AuthFrame>;
}
