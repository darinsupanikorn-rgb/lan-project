import PasswordInput from "@/components/PasswordInput";
import { deleteProjectAction } from "@/app/actions";

export default function DeleteProjectButton({ slug }: { slug: string }) {
  return <details><summary className="btn danger-ghost">ลบโปรเจค</summary>
    <form className="form" action={deleteProjectAction}>
      <input type="hidden" name="slug" value={slug} />
      <label>ยืนยันรหัสผ่านเพื่อลบโปรเจคถาวร<PasswordInput name="password" autoComplete="current-password" required /></label>
      <button className="btn danger" type="submit">ลบถาวร</button>
    </form>
  </details>;
}
