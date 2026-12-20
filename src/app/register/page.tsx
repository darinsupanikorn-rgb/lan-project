import RegisterForm from "@/components/RegisterForm";
import { githubConfigured } from "@/lib/github-oauth";

export const metadata = { title: "สมัครสมาชิก — Lan Project" };

export default function RegisterPage() {
  return <main className="narrow auth-card">
    <h1 className="page-title">สมัครสมาชิก</h1>
    <RegisterForm githubHref={githubConfigured() ? "/api/auth/github" : null} />
  </main>;
}
