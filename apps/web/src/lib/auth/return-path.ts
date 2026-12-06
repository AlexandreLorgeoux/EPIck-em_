import type { Role } from "@/lib/api/models";

// Where to go after signing in. Only paths on this site are accepted:
// "/teams?page=2" yes, "//evil.test" or "https://evil.test" no, so a crafted
// login link cannot send the user to another site (open redirect).
export function safeReturnPath(
  value: string | null | undefined,
  fallback = "/",
): string {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.startsWith("/\\") ||
    // Never back to a sign-in form once signed in
    value.startsWith("/login") ||
    value.startsWith("/register")
  ) {
    return fallback;
  }
  return value;
}

// Sign-in or sign-up page URL that brings the user back to `returnTo`
// afterwards
const withNext = (page: string, returnTo?: string | null) => {
  const next = safeReturnPath(returnTo, "");
  return next && next !== "/"
    ? `${page}?next=${encodeURIComponent(next)}`
    : page;
};

export const loginPath = (returnTo?: string | null) =>
  withNext("/login", returnTo);

export const registerPath = (returnTo?: string | null) =>
  withNext("/register", returnTo);

// Where each role lands after signing in, when no page asked for it:
// admins where they work, everyone else on the home page
export const landingFor = (role: Role) => (role === "admin" ? "/admin" : "/");
