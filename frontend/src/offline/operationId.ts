/**
 * Generates a unique client operation_id for idempotent offline sync deduplication (A10).
 */
export function generateOperationId(prefix = "op"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
