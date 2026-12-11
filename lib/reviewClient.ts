// Pure submit/key state for the /review form. No DOM, no fetch: the page binds events and
// renders `ui`, this module decides what to send and when the idempotency key is minted or
// dropped. Contract §0: the key is minted per submission intent, reused by a retry with an
// unchanged payload, and cleared by any field edit.
// Enforced by: lib/reviewClient.test.ts.

export const COMMENT_LIMIT = 1000;

export interface ReviewPayload {
  lid: string;
  rating: number;
  comment?: string;
}

export type ReviewUi =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "invalid"; rating: boolean; comment: boolean }
  | { kind: "error"; field: "lid" | null }
  | { kind: "sent" };

export interface ReviewRequest {
  key: string;
  payload: ReviewPayload;
  requestId: number;
}

export interface ReviewState {
  lid: string;
  key: string | null;
  rating: number | null;
  comment: string;
  ui: ReviewUi;
  requestId: number;
  mint: () => string;
}

export interface SubmitOutcome {
  state: ReviewState;
  request: ReviewRequest | null;
}

export interface ReviewOptions {
  lid: string;
  mint?: () => string;
}

function isRating(value: number | null): value is number {
  return value !== null && Number.isInteger(value) && value >= 1 && value <= 5;
}

export function createReviewState(options: ReviewOptions): ReviewState {
  return {
    lid: options.lid,
    key: null,
    rating: null,
    comment: "",
    ui: { kind: "idle" },
    requestId: 0,
    mint: options.mint ?? (() => crypto.randomUUID()),
  };
}

/** Any change to the draft abandons the previous submission intent, so its key is dropped. */
export function editRating(state: ReviewState, rating: number | null): ReviewState {
  return {
    ...state,
    key: null,
    rating: isRating(rating) ? rating : null,
    ui: { kind: "idle" },
  };
}

export function editComment(state: ReviewState, comment: string): ReviewState {
  return { ...state, key: null, comment, ui: { kind: "idle" } };
}

function begin(state: ReviewState, key: string): SubmitOutcome {
  const text = state.comment.trim();
  const requestId = state.requestId + 1;
  const payload: ReviewPayload = { lid: state.lid, rating: state.rating as number };
  if (text !== "") payload.comment = text;
  return {
    state: { ...state, key, ui: { kind: "sending" }, requestId },
    request: { key, payload, requestId },
  };
}

/** Validates the draft; a failed validation stays local and mints no key. */
export function submit(state: ReviewState): SubmitOutcome {
  const ratingBad = !isRating(state.rating);
  const commentBad = state.comment.trim().length > COMMENT_LIMIT;
  if (ratingBad || commentBad) {
    return { state: { ...state, ui: { kind: "invalid", rating: ratingBad, comment: commentBad } }, request: null };
  }
  return begin(state, state.key ?? state.mint());
}

/** Retry is only offered for a failed request, so it reuses that request's key. */
export function retry(state: ReviewState): SubmitOutcome {
  if (state.key === null) return submit(state);
  return begin(state, state.key);
}

/**
 * Folds one HTTP outcome back into the state. A response for an earlier request is ignored so a
 * slow failure cannot overwrite the newer attempt. Status 0 is the page's network/abort path.
 */
export function response(
  state: ReviewState,
  requestId: number,
  status: number,
  body: unknown,
): ReviewState {
  if (requestId !== state.requestId) return state;
  if (status === 200) return { ...state, ui: { kind: "sent" } };
  if (status === 422) {
    const field =
      typeof body === "object" && body !== null ? (body as Record<string, unknown>).field : undefined;
    if (field === "rating") return { ...state, ui: { kind: "invalid", rating: true, comment: false } };
    if (field === "comment") return { ...state, ui: { kind: "invalid", rating: false, comment: true } };
    if (field === "lid") return { ...state, ui: { kind: "error", field: "lid" } };
  }
  return { ...state, ui: { kind: "error", field: null } };
}
