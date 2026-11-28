// Older saved views must not override the restored material-first default.
export const RESULT_ORDER_VERSION = "material-first-v1";
export function restoreResultOrder(savedOrder, savedVersion) {
  return savedVersion === RESULT_ORDER_VERSION && savedOrder === "set" ? "set" : "material";
}
