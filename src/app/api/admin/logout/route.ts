import { ADMIN_COOKIE_NAME, getSessionCookieOptions } from "@/lib/auth/session";
import { jsonNoStore } from "@/lib/api/http";

export const dynamic = "force-dynamic";

/**
 * Clears the Proctor/Admin session cookie.
 */
export async function POST() {
  const response = jsonNoStore({ ok: true });
  response.cookies.set(ADMIN_COOKIE_NAME, "", {
    ...getSessionCookieOptions(0),
    expires: new Date(0),
  });
  return response;
}
