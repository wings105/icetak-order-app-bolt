import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseReviewRoute, syncReviewNotice, REVIEW_NOTICE_ID } from "../supabase/functions/_shared/review-route.ts";
import { reviewDecision, verifiedPreview } from "../supabase/functions/customer-design-review/decision.ts";
import { customerReviewDecision } from "../supabase/functions/clickup-order-brief/lifecycle.ts";

test("Dedicated Edit & Review product overrides a legacy No Review SKU across the AutoBrief profiles", () => {
  const packageSku = "N - No review (URGENT)";
  for (const title of [
    "[Pre Order 2-3hari] Edit & Review by turn | Printing Service Edible Image",
    "Wafer image | Edit and Review",
    "Acrylic cake topper | Edit + Review",
    "Glossy topper | Edit & Review",
  ]) {
    assert.deepEqual(customerReviewDecision({ title, packageSku, variation: "3.5 × 3.5 inch, Round" }), {
      required: true, reason: "Purchased Edit & Review product requires review",
    });
  }
  for (const title of ["Print Only / No Review", "Cake topper with review options", "Edit & Review / No Review"]) {
    assert.equal(customerReviewDecision({ title, packageSku }).required, false);
  }
});

const inbound = (id, channel, text_content) => ({ id, channel, text_content, direction: "inbound" });
const detail = {
  provider: "shopee", phone: "0123456789", contextVerified: true,
  messages: [inbound("wa-proof", "whatsapp", "Tulisan Happy Birthday")],
};

test("Shopee with no phone goes directly to ShopeeChat, even if chat is unavailable or includes WhatsApp evidence", () => {
  for (const phone of ["", null, "-", "masked number", "00000000", "****1234"]) {
    assert.deepEqual(chooseReviewRoute({ ...detail, phone, contextVerified: false }), {
      channel: "shopee", reason: "shopee_no_phone", evidence: [],
    });
  }
});

test("AutoBrief uses accepted exact-order channel evidence", () => {
  assert.equal(chooseReviewRoute(detail).channel, "whatsapp");
  assert.equal(chooseReviewRoute({ ...detail, messages: [], note: "Nur Aisyah 7" }).channel, "shopee");
  assert.equal(chooseReviewRoute({ ...detail, messages: [inbound("sh-proof", "shopee", "Tulisan untuk Ali")] }).channel, "shopee");
  assert.equal(chooseReviewRoute({ ...detail, messages: [...detail.messages, inbound("sh", "shopee", "ok")] }).channel, "whatsapp");
  assert.equal(chooseReviewRoute({ ...detail, messages: [...detail.messages, inbound("sh", "shopee", "versi biru")] }).channel, null);
  assert.equal(chooseReviewRoute({ ...detail, contextVerified: false }).channel, null);
});

function mockNotice(initial) {
  const writes = [];
  const notice = {
    id: REVIEW_NOTICE_ID, type: "labels", value: initial,
    type_config: { options: [
      { id: "wa-option", label: "Review-WA" }, { id: "shop-option", label: "REVIEW ke shopeechat" },
      { id: "urgent", label: "URGENT " }, { id: "pickup", label: "PICKUP" },
    ] },
  };
  return {
    writes,
    click: async (_token, _path, method, body) => {
      if (method === "POST") {
        writes.push(body.value);
        notice.value = body.value;
      }
      return { id: "fixture-task", list: { id: "18375902" }, status: { status: "acrylic" }, custom_fields: [notice] };
    },
  };
}

test("Notice write uses live option IDs, preserves unrelated labels and confirms the update by reading back", async () => {
  const fixture = mockNotice(["urgent", "wa-option", "pickup"]);
  const decision = chooseReviewRoute({ ...detail, phone: "" });
  const result = await syncReviewNotice(fixture.click, "test", "fixture-task", "acrylic", decision, null);
  assert.deepEqual(fixture.writes, [["urgent", "pickup", "shop-option"]]);
  assert.equal(result.synced, true);
  await syncReviewNotice(fixture.click, "test", "fixture-task", "acrylic", decision, result.option_id);
  assert.equal(fixture.writes.length, 1);
});

test("With a phone, AutoBrief does not overwrite a conflicting staff route", async () => {
  const fixture = mockNotice(["urgent", "shop-option"]);
  const result = await syncReviewNotice(fixture.click, "test", "fixture-task", "acrylic", chooseReviewRoute(detail), null);
  assert.equal(result.error, "NOTICE_ROUTE_STAFF_CONFLICT");
  assert.equal(fixture.writes.length, 0);
});

test("Dispatch chooses only the exact versioned print attachment, and rejects multiple matching files", () => {
  const art = { id: "asset", is_image: true, name: "PRINT-ORDER1-fixture-task-1.jpg" };
  assert.equal(verifiedPreview([art], "ORDER1", "fixture-task")?.id, "asset");
  assert.equal(verifiedPreview([art, { ...art, id: "another" }], "ORDER1", "fixture-task"), null);
  assert.equal(verifiedPreview([{ ...art, name: "customer-reference.jpg" }], "ORDER1", "fixture-task"), null);
});

const at = "2026-12-10T13:00:00.000Z";
const reply = { id: "reply1", timestamp: at, reply_to: "provider-preview" };
const decisionInput = {
  channel: "whatsapp", reviewId: "fixture-review", code: "CASE01", providerIds: ["provider-preview"], sentAt: at, messages: [],
};

test("Approval requires the exact preview and handles retries, version mismatches and contradictory responses", () => {
  const button = { ...reply, button: "fixture-review:approve" };
  assert.deepEqual(reviewDecision({ ...decisionInput, messages: [button, button] }), { outcome: "approved", replyId: "reply1" });
  assert.deepEqual(reviewDecision({ ...decisionInput, messages: [{ ...button, reply_to: "old-version" }] }), { outcome: "waiting" });
  assert.deepEqual(reviewDecision({ ...decisionInput, messages: [{ ...button, reply_to: null }] }), { outcome: "waiting" });
  assert.equal(reviewDecision({ ...decisionInput, messages: [button, { ...reply, id: "reply2", button: "fixture-review:revise" }] }).outcome, "attention");
  assert.equal(reviewDecision({ ...decisionInput, messages: [{ ...reply, type: "image" }] }).outcome, "revision");
});

test("ShopeeChat accepts only current code or explicit quoted approval", () => {
  const input = { ...decisionInput, channel: "shopee" };
  assert.equal(reviewDecision({ ...input, messages: [{ ...reply, text: "ok" }] }).outcome, "attention");
  assert.equal(reviewDecision({ ...input, messages: [{ ...reply, reply_to: null, text: "LULUS CASE01" }] }).outcome, "approved");
  assert.equal(reviewDecision({ ...input, messages: [{ ...reply, reply_to: null, text: "LULUS OLD" }] }).outcome, "waiting");
});
