import { forms, type FormKind } from "./fields";

export const MAX_BODY_BYTES = 128 * 1024;
export const MAX_TEXT_LENGTH = 10000;
export type Submission = { kind: FormKind; id: string; fields: Record<string, string>; measurementConsent: boolean; journeyConsent?: boolean; journeyToken?: string };
export class FormError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function validateSubmission(value: unknown): Submission {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new FormError("Please check your form and try again.");
  const data = value as Record<string, unknown>;
  if (Object.keys(data).some(k => !["kind", "id", "fields", "website", "measurementConsent", "journeyConsent", "journeyToken"].includes(k))) throw new FormError("Unexpected form fields.");
  if (data.measurementConsent !== undefined && typeof data.measurementConsent !== "boolean") throw new FormError("Please check your measurement preference.");
  if (data.journeyConsent !== undefined && typeof data.journeyConsent !== "boolean") throw new FormError("Please check your measurement preference.");
  if (data.website !== "") throw new FormError("Unable to submit this form.");
  if (data.kind !== "ordering" && data.kind !== "onboarding") throw new FormError("Unknown form.");
  if (typeof data.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.id)) throw new FormError("Please reload the page and try again.");
  if (!data.fields || typeof data.fields !== "object" || Array.isArray(data.fields)) throw new FormError("Please check your form fields.");
  const supplied = data.fields as Record<string, unknown>;
  const spec = forms[data.kind];
  if (Object.keys(supplied).some(k => !spec.fields.some(f => f.id === k))) throw new FormError("Unexpected form fields.");
  const fields: Record<string, string> = {};
  for (const field of spec.fields) {
    const raw = supplied[field.id] ?? "";
    if (typeof raw !== "string" || !raw.isWellFormed() || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(raw)) throw new FormError("Please use plain text in your answers.");
    if (field.type !== "textarea" && /[\r\n]/.test(raw)) throw new FormError("Contact details must be on one line.");
    const text = raw.trim();
    if (field.required && !text) throw new FormError(`Please complete: ${field.label}.`);
    if (raw.length > (field.maxLength ?? MAX_TEXT_LENGTH)) throw new FormError(`Please shorten: ${field.label}.`);
    if (field.type === "email" && text && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(text)) throw new FormError("Please enter a valid email address.");
    fields[field.id] = text;
  }
  return { kind: data.kind, id: data.id.toLowerCase(), fields, measurementConsent: data.measurementConsent === true, ...(data.journeyConsent === true ? {journeyConsent:true}: {}), ...(typeof data.journeyToken === "string" && /^[a-f0-9]{64}$/.test(data.journeyToken) ? {journeyToken:data.journeyToken} : {}) };
}

export async function readLimitedJson(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new FormError("Unsupported form format.", 415);
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) throw new FormError("Your form is too long.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new FormError("The form is empty.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) { await reader.cancel(); throw new FormError("Your form is too long.", 413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)); }
  catch { throw new FormError("The form could not be read. Please try again."); }
}

export function checkOrigin(request: Request, expected: string) {
  if (request.headers.get("origin") !== expected || request.headers.get("sec-fetch-site") === "cross-site") throw new FormError("Please submit from this website.", 403);
}
