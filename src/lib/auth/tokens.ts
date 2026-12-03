import crypto from "node:crypto";

const TOKEN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomSegment(length: number): string {
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += TOKEN_ALPHABET[crypto.randomInt(TOKEN_ALPHABET.length)];
  }
  return out;
}

/**
 * Generates a human-readable, unambiguous access token (`TRIAL-XXXX-XXXX`).
 */
export function generateTrialToken(): string {
  return `TRIAL-${randomSegment(4)}-${randomSegment(4)}`;
}

/**
 * Normalizes a participant access token (trimmed, uppercased) and returns its SHA-256 hex digest.
 */
export function hashToken(rawToken: string): string {
  return crypto
    .createHash("sha256")
    .update(rawToken.trim().toUpperCase())
    .digest("hex");
}

/**
 * Generates a cryptographically random 64-char hex device-lock session hash.
 */
export function generateSessionHash(): string {
  return crypto.randomBytes(32).toString("hex");
}
