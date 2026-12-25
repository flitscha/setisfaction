import { createHash, randomBytes } from "node:crypto";

export function createToken(): string {
  return randomBytes(32).toString("base64url");
}

// A plain hash is enough: the token is 256 random bits, not a password.
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
