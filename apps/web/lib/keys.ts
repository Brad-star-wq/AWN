// A fresh idempotency key for one submit attempt (one buy, one intake, one
// adjustment). `crypto.randomUUID` only exists in secure contexts (https or
// localhost) — opening the dev server from a phone over http://192.168… has no
// such function, so fall back rather than crash the form.
export function newSubmitKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const part = () => Math.random().toString(36).slice(2, 12);
  return `k-${Date.now().toString(36)}-${part()}${part()}`;
}
