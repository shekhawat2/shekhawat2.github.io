import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "site_admin_session";

function getAdminPassword(): string {
  return process.env.ADMIN_PASSWORD ?? "";
}

function getSessionSalt(): string {
  return process.env.ADMIN_SESSION_SALT ?? "site-admin-salt";
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

export function createAdminSessionValue(password: string): string {
  const salt = getSessionSalt();
  return createHash("sha256").update(`${password}:${salt}`).digest("hex");
}

export function verifyAdminPassword(inputPassword: string): boolean {
  const password = getAdminPassword();
  if (!password) return false;

  const left = digest(inputPassword);
  const right = digest(password);

  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function isAdminConfigured(): boolean {
  return getAdminPassword().length > 0;
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const password = getAdminPassword();
  if (!password) return false;

  const expected = createAdminSessionValue(password);
  const cookieStore = await cookies();
  const actual = cookieStore.get(ADMIN_COOKIE_NAME)?.value;

  if (!actual || actual.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}
