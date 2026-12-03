import { SignJWT, jwtVerify } from "jose";

export const PARTICIPANT_COOKIE_NAME = "trial_participant";
export const ADMIN_COOKIE_NAME = "trial_admin";

export interface ParticipantSessionPayload {
  participantId: number;
  batchId: number;
  sessionHash: string;
}

export interface SessionCookieOptions {
  httpOnly: true;
  sameSite: "lax";
  path: "/";
  secure: boolean;
  maxAge?: number;
}

/**
 * Returns standard HTTP-only cookie flags required for participant and admin sessions.
 */
export function getSessionCookieOptions(
  maxAgeSeconds?: number
): SessionCookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    ...(maxAgeSeconds !== undefined ? { maxAge: maxAgeSeconds } : {}),
  };
}

function getSessionSecretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET?.trim() ?? "";
  if (secret.length < 32) {
    throw new Error(
      "SESSION_SECRET environment variable must be set and at least 32 characters long."
    );
  }
  return new TextEncoder().encode(secret);
}

/**
 * Signs a stateless HS256 JWT for a device-locked participant session.
 */
export async function signParticipantCookie(
  payload: ParticipantSessionPayload
): Promise<string> {
  return new SignJWT({
    role: "participant",
    participantId: payload.participantId,
    batchId: payload.batchId,
    sessionHash: payload.sessionHash,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("6h")
    .sign(getSessionSecretKey());
}

/**
 * Verifies a participant session JWT and returns its normalized payload, or null if invalid.
 */
export async function verifyParticipantCookie(
  token: string
): Promise<ParticipantSessionPayload | null> {
  if (!token || !token.trim()) {
    return null;
  }
  try {
    const { payload } = await jwtVerify(token, getSessionSecretKey(), {
      algorithms: ["HS256"],
    });
    if (
      payload.role !== "participant" ||
      typeof payload.participantId !== "number" ||
      !Number.isInteger(payload.participantId) ||
      typeof payload.batchId !== "number" ||
      !Number.isInteger(payload.batchId) ||
      typeof payload.sessionHash !== "string" ||
      payload.sessionHash.length === 0
    ) {
      return null;
    }
    return {
      participantId: payload.participantId,
      batchId: payload.batchId,
      sessionHash: payload.sessionHash,
    };
  } catch {
    return null;
  }
}

/**
 * Signs a stateless HS256 JWT for the single Proctor/Admin session.
 */
export async function signAdminCookie(): Promise<string> {
  return new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(getSessionSecretKey());
}

/**
 * Verifies a Proctor/Admin session JWT.
 */
export async function verifyAdminCookie(token: string): Promise<boolean> {
  if (!token || !token.trim()) {
    return false;
  }
  try {
    const { payload } = await jwtVerify(token, getSessionSecretKey(), {
      algorithms: ["HS256"],
    });
    return payload.role === "admin";
  } catch {
    return false;
  }
}
