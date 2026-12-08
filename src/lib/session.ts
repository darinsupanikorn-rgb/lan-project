import { cookies } from "next/headers";
import { getUserById, type UserView } from "./queries";

const COOKIE = "sila_uid";

export async function getCurrentUser(): Promise<UserView | null> {
  const store = await cookies();
  const id = store.get(COOKIE)?.value;
  if (!id) return null;
  return getUserById(id);
}

export async function setSession(userId: string): Promise<void> {
  const store = await cookies();
  store.set(COOKIE, userId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearSession(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE);
}
