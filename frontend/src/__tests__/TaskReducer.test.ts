import { describe, expect, it } from "vitest";

import { INITIAL_TASK_STATE, taskReducer } from "../app/taskReducer";

describe("taskReducer", () => {
  it("tracks navigation back stack cleanly", () => {
    let state = taskReducer(INITIAL_TASK_STATE, { type: "NAVIGATE", view: "f01" });
    state = taskReducer(state, { type: "NAVIGATE", view: "f04" });
    expect(state.view).toBe("f04");
    expect(state.backStack).toEqual(["home", "f01"]);

    state = taskReducer(state, { type: "GO_BACK" });
    expect(state.view).toBe("f01");
    expect(state.backStack).toEqual(["home"]);

    state = taskReducer(state, { type: "RESET_HOME" });
    expect(state.view).toBe("home");
    expect(state.backStack).toEqual([]);
  });

  it("increments revision and invalidates prior preview_hash on every edit (A01)", () => {
    let state = taskReducer(INITIAL_TASK_STATE, {
      type: "START_DRAFT",
      draftId: "drf_1",
      kind: "expense",
      item: "milk",
      amountInr: "150",
    });
    expect(state.draft?.revision).toBe(1);

    state = taskReducer(state, {
      type: "SET_BOUND_PREVIEW",
      review: {
        draftId: "drf_1",
        revision: 1,
        generation: 1,
        preview: {
          action_id: "act_1",
          action_type: "expense",
          amount_inr: "150.00",
          expected_record_version: 1,
          items: [],
          preview_hash: "a".repeat(64),
          expires_at: new Date(Date.now() + 60_000).toISOString(),
          readback_te: "₹150",
          readback_en: "₹150",
          practice_mode: false,
          capital_reserve_warning: false,
          over_limit_by_inr: "0.00",
          blocks_recording: false,
        },
      },
    });
    expect(state.review?.preview.preview_hash).toBe("a".repeat(64));
    expect(state.draft?.status).toBe("ready");

    // Edit ₹150 -> ₹120 invalidates bound preview immediately
    state = taskReducer(state, {
      type: "EDIT_DRAFT",
      patch: { amountInr: "120" },
    });
    expect(state.draft?.revision).toBe(2);
    expect(state.draft?.amountInr).toBe("120");
    expect(state.draft?.status).toBe("editing");
    expect(state.review).toBeNull();

    // Stale async preview for revision 1 must be ignored
    state = taskReducer(state, {
      type: "SET_BOUND_PREVIEW",
      review: {
        draftId: "drf_1",
        revision: 1,
        generation: 1,
        preview: {
          action_id: "act_1",
          action_type: "expense",
          amount_inr: "150.00",
          expected_record_version: 1,
          items: [],
          preview_hash: "b".repeat(64),
          expires_at: new Date(Date.now() + 60_000).toISOString(),
          readback_te: "₹150",
          readback_en: "₹150",
          practice_mode: false,
          capital_reserve_warning: false,
          over_limit_by_inr: "0.00",
          blocks_recording: false,
        },
      },
    });
    expect(state.review).toBeNull();
  });

  it("clears captions and bound previews on privacy lock", () => {
    let state = taskReducer(INITIAL_TASK_STATE, {
      type: "SET_CAPTION",
      caption: "₹4,000 budget left",
    });
    state = taskReducer(state, { type: "LOCK_PRIVACY_RESET" });
    expect(state.caption).toBe("");
    expect(state.review).toBeNull();
  });
});
