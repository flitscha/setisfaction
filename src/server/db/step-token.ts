import { createHash } from "node:crypto";

// A plain hash is enough: the token is 256 random bits, not a password.
export function hashStepToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
