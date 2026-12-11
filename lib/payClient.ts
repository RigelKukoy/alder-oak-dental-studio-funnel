// Client state machine for the /pay actions; components/PayActions.astro is a thin DOM binding over it.
// Idempotency-Key rule (contract §0): one key per submission intent, reused only by Try again with an
// unchanged payload, cleared when the action changes or the note is edited. Each send gets a request id,
// and a response whose id is not the one in flight is dropped, so a late reply can never overwrite a newer one.
// Pure: no DOM, no fetch, the key minter is injected. Enforced by: lib/payClient.test.ts.

export type PayAction = "paid" | "dispute";

export interface PayLink {
  lid: string;
  service_key: string;
  exp: string;
  sig: string;
}

export interface PayPayload extends PayLink {
  action: PayAction;
  note?: string;
}

export type PayUi =
  | { kind: "idle" }
  | { kind: "submitting"; action: PayAction }
  | { kind: "invalid"; field: string }
  | { kind: "recoverable" }
  | { kind: "success"; action: PayAction; amountCents: number };

export interface PayState {
  readonly link: PayLink;
  readonly action: PayAction | null;
  readonly note: string;
  /** Key of the current intent; null until the next submit mints one. */
  readonly key: string | null;
  /** Payload of the latest send (what is in flight, or what Try again resends). */
  readonly payload: PayPayload | null;
  /** Id of the request in flight; null when nothing is pending. */
  readonly request: number | null;
  readonly seq: number;
  readonly ui: PayUi;
}

export function createPayState(link: PayLink): PayState {
  return { link, action: null, note: "", key: null, payload: null, request: null, seq: 0, ui: { kind: "idle" } };
}

const locked = (s: PayState): boolean => s.ui.kind === "submitting" || s.ui.kind === "success";

export function selectAction(s: PayState, action: PayAction): PayState {
  if (locked(s) || s.action === action) return s;
  return { ...s, action, key: null };
}

export function editNote(s: PayState, note: string): PayState {
  return note === s.note ? s : { ...s, note, key: null };
}

export function submit(s: PayState, mintKey: () => string): PayState {
  if (locked(s) || s.action === null) return s;
  const note = s.action === "dispute" ? s.note.trim() : "";
  const payload: PayPayload = { ...s.link, action: s.action, ...(note === "" ? {} : { note }) };
  const seq = s.seq + 1;
  return {
    ...s,
    key: s.key ?? mintKey(),
    payload,
    request: seq,
    seq,
    ui: { kind: "submitting", action: s.action },
  };
}

export function retry(s: PayState, mintKey: () => string): PayState {
  return s.ui.kind === "recoverable" ? submit(s, mintKey) : s;
}

/** `status` 0 means the request never got an HTTP answer (network error, timeout, abort). */
export function respond(s: PayState, requestId: number, status: number, body: unknown): PayState {
  if (requestId !== s.request || s.ui.kind !== "submitting") return s;
  const record = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : null;
  const amount = record?.amountCents;
  const ui: PayUi =
    status === 200 && record?.status === "ok" && Number.isInteger(amount) && (amount as number) >= 0
      ? { kind: "success", action: s.ui.action, amountCents: amount as number }
      : status === 422 && typeof record?.field === "string"
        ? { kind: "invalid", field: record.field }
        : { kind: "recoverable" };
  return { ...s, request: null, ui };
}
