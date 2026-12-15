// lib/cashOtp.ts
// In-memory OTP store for deleting cash vouchers. Shared by
// /api/cash/[id]/delete-otp (issue) and /api/cash/[id] DELETE (verify).
// Kept on globalThis so it survives dev hot reloads.
import { randomInt } from "node:crypto";

type OtpEntry = { otp: string; expires: number; attempts: number };

const g = globalThis as unknown as { cashOtpStore?: Map<string, OtpEntry> };
const store: Map<string, OtpEntry> = (g.cashOtpStore ??= new Map());

export const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

export function issueCashOtp(voucherId: string): string {
  const otp = randomInt(100000, 1000000).toString();
  store.set(voucherId, {
    otp,
    expires: Date.now() + OTP_TTL_MS,
    attempts: 0,
  });
  return otp;
}

export function verifyCashOtp(
  voucherId: string,
  otp: string,
): { ok: true } | { ok: false; message: string } {
  const entry = store.get(voucherId);
  if (!entry) {
    return { ok: false, message: "OTP not found. Please request a new OTP." };
  }
  if (Date.now() > entry.expires) {
    store.delete(voucherId);
    return { ok: false, message: "OTP has expired. Please request a new OTP." };
  }
  if (entry.otp !== otp) {
    entry.attempts += 1;
    if (entry.attempts >= MAX_ATTEMPTS) {
      store.delete(voucherId);
      return {
        ok: false,
        message: "Too many wrong attempts. Please request a new OTP.",
      };
    }
    return { ok: false, message: "Invalid OTP. Please try again." };
  }
  store.delete(voucherId); // one-time use
  return { ok: true };
}
