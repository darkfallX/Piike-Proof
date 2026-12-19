import type { Stage } from "./model";
export const transitions: Record<Stage, Stage[]> = {
  INITIATED: ["CRYPTO_CONFIRMED", "FAILED"],
  CRYPTO_CONFIRMED: ["NAIRA_PROCESSING", "FAILED"],
  NAIRA_PROCESSING: ["SETTLED", "FAILED"],
  SETTLED: ["REVERSED"],
  FAILED: [],
  REVERSED: [],
};
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function ensure(
  ok: unknown,
  message = "Check your payment details.",
  code = "INVALID_REQUEST",
  status = 400,
): asserts ok {
  if (!ok) throw new HttpError(status, code, message);
}
