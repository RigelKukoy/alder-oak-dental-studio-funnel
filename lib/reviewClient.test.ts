import { describe, expect, it } from "vitest";
import {
  createReviewState,
  editComment,
  editRating,
  response,
  retry,
  submit,
  type ReviewRequest,
} from "./reviewClient";

const LID = "aod_9f4c2a1b";

function minted() {
  let n = 0;
  return () => `key-${++n}`;
}

function ready(mint = minted()) {
  const state = editRating(createReviewState({ lid: LID, mint }), 5);
  const first = submit(state);
  if (first.request === null) throw new Error("expected a request");
  return { mint, state: first.state, request: first.request };
}

describe("createReviewState / edit transitions", () => {
  it("starts idle with no key and no request", () => {
    const state = createReviewState({ lid: LID });
    expect(state.ui).toEqual({ kind: "idle" });
    expect(state.key).toBeNull();
    expect(state.requestId).toBe(0);
  });

  it("clears the minted key on a rating edit", () => {
    const { state } = ready();
    expect(state.key).toBe("key-1");
    const edited = editRating(state, 4);
    expect(edited.key).toBeNull();
    expect(edited.rating).toBe(4);
    expect(edited.ui).toEqual({ kind: "idle" });
  });

  it("clears the minted key on a comment edit and keeps the text", () => {
    const { state } = ready();
    const edited = editComment(state, "The hygienist was gentle.");
    expect(edited.key).toBeNull();
    expect(edited.comment).toBe("The hygienist was gentle.");
  });
});

describe("submit", () => {
  it("mints one key with the compiled payload and enters sending", () => {
    const state = editComment(editRating(createReviewState({ lid: LID, mint: minted() }), 4), "  short note  ");
    const out = submit(state);
    expect(out.request).toEqual<ReviewRequest>({
      key: "key-1",
      payload: { lid: LID, rating: 4, comment: "short note" },
      requestId: 1,
    });
    expect(out.state.ui).toEqual({ kind: "sending" });
    expect(out.state.key).toBe("key-1");
  });

  it("omits an empty comment and refuses a missing rating", () => {
    const empty = submit(createReviewState({ lid: LID, mint: minted() }));
    expect(empty.request).toBeNull();
    expect(empty.state.ui).toEqual({ kind: "invalid", rating: true, comment: false });

    const noComment = submit(editRating(createReviewState({ lid: LID, mint: minted() }), 3));
    expect(noComment.request?.payload).toEqual({ lid: LID, rating: 3 });
  });

  it("refuses a comment over 1000 characters", () => {
    let state = editRating(createReviewState({ lid: LID, mint: minted() }), 5);
    state = editComment(state, "a".repeat(1001));
    const out = submit(state);
    expect(out.request).toBeNull();
    expect(out.state.ui).toEqual({ kind: "invalid", rating: false, comment: true });
  });
});

describe("response and retry", () => {
  it("reuses the key on retry after a 503 and after a network failure", () => {
    const { state, request } = ready();
    const failed = response(state, request.requestId, 503, { status: "unavailable" });
    expect(failed.ui).toEqual({ kind: "error", field: null });

    const again = retry(failed);
    expect(again.request?.key).toBe("key-1");
    expect(again.request?.payload).toEqual(request.payload);
    expect(again.request?.requestId).toBe(request.requestId + 1);

    const offline = response(again.state, again.request!.requestId, 0, null);
    expect(offline.ui).toEqual({ kind: "error", field: null });
    expect(retry(offline).request?.key).toBe("key-1");
  });

  it("preserves the rating and comment through an error", () => {
    let state = editComment(editRating(createReviewState({ lid: LID, mint: minted() }), 2), "Keep the note.");
    const out = submit(state);
    state = response(out.state, out.request!.requestId, 503, null);
    expect(state.rating).toBe(2);
    expect(state.comment).toBe("Keep the note.");
  });

  it("maps a 422 field to the inline errors", () => {
    const { state, request } = ready();
    expect(response(state, request.requestId, 422, { status: "invalid", field: "rating" }).ui).toEqual({
      kind: "invalid",
      rating: true,
      comment: false,
    });
    expect(response(state, request.requestId, 422, { status: "invalid", field: "comment" }).ui).toEqual({
      kind: "invalid",
      rating: false,
      comment: true,
    });
    expect(response(state, request.requestId, 422, { status: "invalid", field: "lid" }).ui).toEqual({
      kind: "error",
      field: "lid",
    });
  });

  it("marks a 200 as sent", () => {
    const { state, request } = ready();
    expect(response(state, request.requestId, 200, { status: "ok", lid: LID }).ui).toEqual({ kind: "sent" });
  });

  it("ignores a stale response for a superseded request", () => {
    const { state, request } = ready();
    const edited = editComment(state, "Changed my mind.");
    const second = submit(edited);
    expect(second.request?.requestId).toBe(2);
    expect(second.request?.key).toBe("key-2");

    const stale = response(second.state, request.requestId, 200, { status: "ok", lid: LID });
    expect(stale).toBe(second.state);
    expect(stale.ui).toEqual({ kind: "sending" });

    const fresh = response(second.state, second.request!.requestId, 200, { status: "ok", lid: LID });
    expect(fresh.ui).toEqual({ kind: "sent" });
  });
});
