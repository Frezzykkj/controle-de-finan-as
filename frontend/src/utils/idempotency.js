// Idempotency keys for money-moving requests.
//
// A retry of the same attempt (same payload, e.g. after a timeout) must reuse
// the key so the backend returns the original record instead of creating a
// second one. A changed payload is a new attempt and gets a new key.

export function newIdempotencyKey(cryptoImpl = globalThis.crypto) {
  // randomUUID only exists in secure contexts (HTTPS/localhost); a LAN IP over
  // plain HTTP during development still has getRandomValues.
  if (typeof cryptoImpl?.randomUUID === "function") return cryptoImpl.randomUUID();
  const bytes = new Uint8Array(16);
  cryptoImpl.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function keyForAttempt(holder, payload, cryptoImpl = globalThis.crypto) {
  const fingerprint = JSON.stringify(payload);
  if (holder.current?.fingerprint !== fingerprint) {
    holder.current = { fingerprint, key: newIdempotencyKey(cryptoImpl) };
  }
  return holder.current.key;
}
