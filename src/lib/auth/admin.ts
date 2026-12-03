import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { ADMIN_COOKIE_NAME, verifyAdminCookie } from "@/lib/auth/session";

/**
 * Verifies a plaintext Proctor password against the lazily read `ADMIN_PASSWORD_HASH` bcrypt hash.
 */
export async function verifyAdminPassword(plain: string): Promise<boolean> {
  if (!plain) {
    return false;
  }
  const hash = process.env.ADMIN_PASSWORD_HASH?.trim() ?? "";
  if (!hash.startsWith("$2")) {
    return false;
  }
  try {
    return await bcrypt.compare(plain, hash);
  } catch {
    return false;
  }
}

/**
 * Reads the HTTP-only admin cookie from Next.js request headers and verifies the session JWT.
 */
export async function requireAdminSession(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!token) {
    return false;
  }
  return verifyAdminCookie(token);
}
