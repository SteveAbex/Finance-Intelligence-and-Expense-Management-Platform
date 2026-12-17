import type { FieldErrors } from "@/lib/validation";

export type ActionState = {
  error?: string;
  success?: string;
  warning?: string;
  fieldErrors?: FieldErrors;
  values?: Record<string, string>;
};

export const initialState: ActionState = {};

/** Echo back non-secret form values so a failed submission keeps what the user typed. */
export function echo(formData: FormData, keys: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of keys) {
    const v = formData.get(k);
    if (typeof v === "string") out[k] = v;
  }
  return out;
}
