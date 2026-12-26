// Zama's relayer and KMS answer asynchronously, so a fresh ciphertext may need several tries.
export const USER_DECRYPT_BUDGET_MS = 40_000;
export const PUBLIC_DECRYPT_BUDGET_MS = 160_000;

// Trying again cannot change these answers.
const FINAL_ERRORS = new Set([
  "SigningRejectedError", "NotEntitledError", "WalletNotConnectedError", "ChainMismatchError", "NoCiphertextError",
]);

export class TimeoutError extends Error {
  override name = "TimeoutError";
}

/** Repeats work until it succeeds or the time budget is used up. A hanging attempt also ends then. */
export async function withRetry<T>(work: () => Promise<T>, budgetMs: number, onRetry?: (attempt: number) => void, pauseMs = 3000): Promise<T> {
  const deadline = Date.now() + budgetMs;
  let last: unknown;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new TimeoutError(`No answer from Zama's network after ${budgetMs / 1000} seconds. Nothing is lost, you can try again.`, { cause: last })),
      budgetMs,
    );
  });
  try {
    for (let attempt = 1; ; attempt++) {
      if (attempt > 1) onRetry?.(attempt);
      try {
        return await Promise.race([work(), expired]);
      } catch (error) {
        if (error instanceof TimeoutError || FINAL_ERRORS.has((error as Error).name)) throw error;
        last = error;
        if (Date.now() + pauseMs >= deadline) {
          throw new TimeoutError(`Zama's network did not finish within ${budgetMs / 1000} seconds. Nothing is lost, you can try again.`, { cause: error });
        }
        await new Promise((resolve) => setTimeout(resolve, pauseMs));
      }
    }
  } finally {
    clearTimeout(timer);
  }
}
