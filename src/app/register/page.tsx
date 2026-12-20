import RegisterForm from "@/components/RegisterForm";

export const metadata = { title: "สมัครสมาชิก — Lan Project" };

export default function RegisterPage() {
  return <main className="narrow auth-card">
    <h1 className="page-title">สมัครสมาชิก</h1>
    <RegisterForm />
  </main>;
}
