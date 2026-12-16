import "server-only";
import { createHash } from "node:crypto";

// Store only the digest of each random share link in the public repository.
const previews = new Map([
  ["academic-crisis", "18423fbc9ad19a3266e3eaa3fb1b2420c971e95bf317185ea7975f2c30cf5882"],
  ["engineering", "f37870ceab672fc5fae0147b11f7b5c57697e0f870b0da5d9eb7146a5297abae"],
]);

export function acceptsPreview(page: string, code?: string): boolean {
  if (!code || !/^[0-9a-f]{40}$/.test(code)) return false;
  return previews.get(page) === createHash("sha256").update(code).digest("hex");
}
