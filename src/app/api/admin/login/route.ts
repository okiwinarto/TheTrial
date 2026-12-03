import { verifyAdminPassword } from "@/lib/auth/admin";
import {
  ADMIN_COOKIE_NAME,
  getSessionCookieOptions,
  signAdminCookie,
} from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  getClientIp,
  jsonNoStore,
  parseJsonBody,
  safeServerError,
} from "@/lib/api/http";
import { adminLoginSchema } from "@/lib/validation/admin-schemas";

export const dynamic = "force-dynamic";

const ADMIN_LOGIN_MAX_ATTEMPTS = 10;
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;

/**
 * Authenticates the single Proctor/Admin account with IP rate limiting and sets an HTTP-only JWT cookie.
 */
export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const rate = await checkRateLimit(
      `admin_login:${clientIp}`,
      ADMIN_LOGIN_MAX_ATTEMPTS,
      ADMIN_LOGIN_WINDOW_MS
    );

    if (!rate.allowed) {
      return jsonNoStore(
        {
          error: "Too many login attempts. Please try again later.",
          retryAfterSec: rate.retryAfterSec,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(rate.retryAfterSec),
          },
        }
      );
    }

    const parsed = await parseJsonBody(request, adminLoginSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    const isValid = await verifyAdminPassword(parsed.data.password);
    if (!isValid) {
      return jsonNoStore({ error: "Invalid administrator password" }, { status: 401 });
    }

    const token = await signAdminCookie();
    const response = jsonNoStore({ ok: true });
    response.cookies.set(
      ADMIN_COOKIE_NAME,
      token,
      getSessionCookieOptions(12 * 60 * 60)
    );
    return response;
  } catch {
    return safeServerError("Authentication service unavailable");
  }
}
