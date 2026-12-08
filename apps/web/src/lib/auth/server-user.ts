import { cookies } from "next/headers";
import type { User } from "@/lib/api/models";
import { getServerApi } from "@/lib/api/server";
import { ACCESS_COOKIE, readAccessToken } from "./session-token";

// Who is signed in, read on the server so the first HTML already shows the
// right menu (no flicker while the browser asks the API). src/proxy.ts has
// renewed an expired access token before this runs. Null when signed out,
// or when the API cannot say: the browser asks again (AuthProvider).
export async function getServerUser(): Promise<User | null> {
  const store = await cookies();
  // A missing or invalid token spares the API call
  if (!(await readAccessToken(store.get(ACCESS_COOKIE)?.value))) return null;
  try {
    const api = await getServerApi();
    return await api.get<User>("/auth/me");
  } catch {
    return null;
  }
}
