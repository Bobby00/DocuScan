import { z } from "zod";

export const GuestSessionRequestSchema = z.object({
  fingerprint: z.string().optional(),
  turnstileToken: z.string().optional(),
});

export const GuestSessionResponseSchema = z.object({
  guestId: z.string(),
  token: z.string(),
  isNew: z.boolean(),
  balance: z.number(),
});

export const QuotaResponseSchema = z.object({
  balance: z.number(),
  tier: z.enum(["guest", "free", "premium"]),
  nextReset: z.string().nullable(),
  chip: z.enum(["ok", "amber", "red"]),
});

export const ConsumeScanRequestSchema = z.object({
  idempotencyKey: z.string().min(1),
  documentId: z.string().optional(),
  pageCount: z.number().int().min(1).default(1),
});

export const ConsumeScanResponseSchema = z.object({
  consumed: z.boolean(),
  balanceAfter: z.number(),
  reason: z.string(),
});

export type GuestSessionRequest = z.infer<typeof GuestSessionRequestSchema>;
export type GuestSessionResponse = z.infer<typeof GuestSessionResponseSchema>;
export type QuotaResponse = z.infer<typeof QuotaResponseSchema>;
export type ConsumeScanRequest = z.infer<typeof ConsumeScanRequestSchema>;
export type ConsumeScanResponse = z.infer<typeof ConsumeScanResponseSchema>;
