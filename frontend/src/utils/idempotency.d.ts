export type AttemptHolder = { current: { fingerprint: string; key: string } | null };

export function newIdempotencyKey(cryptoImpl?: Pick<Crypto, "getRandomValues"> & Partial<Pick<Crypto, "randomUUID">>): string;
export function keyForAttempt(
  holder: AttemptHolder,
  payload: unknown,
  cryptoImpl?: Pick<Crypto, "getRandomValues"> & Partial<Pick<Crypto, "randomUUID">>,
): string;
