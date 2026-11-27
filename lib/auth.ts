import { createHash, timingSafeEqual } from "crypto";

const sha = (s: string) => createHash("sha256").update(s).digest();

// APP_PASSWORD সেট থাকলে সঠিক পাসওয়ার্ড ছাড়া API চলবে না।
export function checkAuth(req: Request): boolean {
  const expected = process.env.APP_PASSWORD;
  if (!expected) return true;
  const got = req.headers.get("x-app-password") ?? "";
  return timingSafeEqual(sha(got), sha(expected));
}
