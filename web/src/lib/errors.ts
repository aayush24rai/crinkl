// A save rejected by a check constraint (Postgres 23514) gets plain words that
// never repeat what was typed.
export const CHECK_FAILED_MESSAGE = "That name or store has characters Crinkl can't save. Please retype it.";

export function saveErrorMessage(prefix: string, error: { message: string; code?: string }): string {
  return error.code === '23514' ? CHECK_FAILED_MESSAGE : `${prefix}: ${error.message}`;
}
