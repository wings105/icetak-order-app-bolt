import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseReviewRoute, syncReviewNotice, REVIEW_NOTICE_ID } from "../supabase/functions/_shared/review-route.ts";
import { acrylicReviewPreview, dispatchChannel, reviewDecision, latestReviewImage } from "../supabase/functions/customer-design-review/decision.ts";
import { customerReviewDecision } from "../supabase/functions/clickup-order-brief/lifecycle.ts";
import { approvalForLatestPreview, customerProof, cutoffFor, reviewCopy, responseBatch, naturalDecision, exactDecision, revisionImages } from "../supabase/functions/customer-design-review/conversation.ts";

test("A task in Review routes by its current Notice labels with no checkbox, stage or AutoBrief", () => {
  const task = values => ({
    status: { status: "Review" },
    custom_fields: [{
      id: REVIEW_NOTICE_ID, type: "labels", value: values,
      type_config: { options: [
        { id: "wa", label: "REVIEW-WA" },
        { id: "shopee", label: "REVIEW ke shopeechat" },
      ] },
    }],
  });
  assert.equal(dispatchChannel(task(["store", "shopee"])), "shopee");
  assert.equal(dispatchChannel(task([{ id: "wa" }])), "whatsapp");
  assert.throws(() => dispatchChannel(task(["store"])), /review_route_missing/);
  assert.throws(() => dispatchChannel(task(["wa", "shopee"])), /review_notice_conflict/);
  assert.throws(() => dispatchChannel({ ...task(["wa"]), status: { status: "Design" } }), /review_task_not_ready/);
});

test("Approval proof quotes only the matched customer evidence and records the local reply time", () => {
  const timestamp = '2030-05-18T22:07:19.000Z';
  const messages = [{id:'customer',timestamp,text:'Ya, design cantik. Boleh teruskan.'},
    {id:'unrelated',timestamp,text:'Bila parcel sampai?'}];
  assert.equal(customerProof('shopee','r1',['customer'],messages),
    'Bukti kelulusan pelanggan · ShopeeChat\n“Ya, design cantik. Boleh teruskan.” — 19/05/2030, 06:07:19 MYT');
  assert.equal(customerProof('whatsapp','r1',['button'],[{id:'button',timestamp,button:'r1:approve'}]),
    'Bukti kelulusan pelanggan · WhatsApp\nButang “Lulus design” — 19/05/2030, 06:07:19 MYT');
  assert.equal(customerProof('shopee','r1',['missing'],messages),null);
});

test("Edit evidence preserves the customer's wording and associates images only with the matching review", () => {
  const sentAt='2030-05-18T22:07:00Z';
  const timestamp='2030-05-18T22:07:19Z';
  const target={id:'r1',reference:'ORDER123',label:'Edible 7 inci',providerIds:['preview1'],sentAt};
  const other={id:'r2',reference:'ORDER123',label:'Edible 4 inci',providerIds:['preview2'],sentAt};
  const wording={id:'edit',timestamp,text:'Boleh tukar tarikh ke 20 Mei?'};
  const a={id:'image-a',timestamp,type:'image',reply_to:'preview1'};
  const b={id:'image-b',timestamp,type:'image',reply_to:'preview2'};
  const unquoted={id:'image-c',timestamp,type:'image'};
  assert.equal(customerProof('shopee',target.id,['edit'],[wording,a,b],'revision'),
    'Arahan edit pelanggan · ShopeeChat\n“Boleh tukar tarikh ke 20 Mei?” — 19/05/2030, 06:07:19 MYT');
  const images=revisionImages(target,[target,other],[wording,a,b,unquoted]);
  assert.deepEqual(images,{matching:[a],ambiguous:true});
  assert.deepEqual(revisionImages(target,[target],[wording,a,b,unquoted]),{matching:[a,unquoted],ambiguous:false});
  assert.deepEqual(revisionImages(target,[target,other],[{...unquoted,text:'Untuk edible 7 inci'}]).matching.map(x=>x.id),['image-c']);
  assert.match(customerProof('whatsapp',target.id,['edit'],[{...wording,button:'r1:revise'}],'revision'),/Butang “Minta ubah”/);
});

test("The message uses the due date for the 5 pm MYT postage estimate separately from the reply cutoff", () => {
  assert.equal(cutoffFor('2026-12-15T00:56:00+08:00'), '2026-12-15T06:30:00.000Z');
  assert.equal(cutoffFor('2026-12-15T00:56:00+08:00','2026-12-15T00:56:39+08:00'), '2026-12-14T06:30:00.000Z');
  const due = String(Date.parse('2026-12-15T00:56:00+08:00'));
  const copy = reviewCopy('ORDER123','Edible 3.5 × 3.5 inci · Bulat','2026-12-14T06:30:00.000Z',due);
  assert.match(copy,/14 Disember, 2\.30 petang/);
  assert.match(copy,/Jangkaan pos pada 15 Disember sekitar pukul 5\.00 petang\./);
  assert.doesNotMatch(copy,/Balas LULUS|kod/i);
  assert.doesNotMatch(reviewCopy('ORDER123','Edible',null,null),/jangkaan pos/i);
});

test("Customer feedback waits one minute and groups text, later corrections, and images", () => {
  const t = Date.parse('2026-12-12T00:00:00Z');
  const sent = new Date(t).toISOString();
  const ms = (sec) => new Date(t + sec * 1000).toISOString();
  const messages = [
    {id:'first', timestamp:ms(5), text:'ya ok'},
    {id:'edit', timestamp:ms(28), text:'tapi tukar tarikh'},
    {id:'image', timestamp:ms(45), type:'image'},
  ];
  assert.equal(responseBatch(messages,sent,t+64000).nextAt,ms(65));
  assert.deepEqual(responseBatch(messages,sent,t+65000).messages.map(m=>m.id),['first','edit','image']);
  const r = {id:'r1', reference:'ORDER123',label:'Edible 7 inci',providerIds:['preview1'],sentAt:sent};
  assert.equal(exactDecision('shopee',r,messages),null);
  assert.equal(naturalDecision(r,[r],messages,{decisions:[{review_id:'r1',intent:'revision',message_ids:['edit','image']}]}).outcome,'revision');
  assert.equal(naturalDecision(r,[r],messages,{decisions:[{review_id:'r1',intent:'approved',message_ids:['first']}]}).outcome,'attention');
});

test("Several previews need matching evidence for each design", () => {
  const sentAt='2026-12-12T00:00:00Z';
  const a={id:'review-a',reference:'ORDER123',label:'Edible 7 inci · Bulat',providerIds:['message-a'],sentAt};
  const b={id:'review-b',reference:'ORDER123',label:'Edible 4 inci · Bulat',providerIds:['message-b'],sentAt};
  const messages=[{id:'answer',timestamp:sentAt,text:'edible 7 inch ok, edible 4 inch nak tukar tarikh'}];
  const output={decisions:[
    {review_id:a.id,intent:'approved',message_ids:['answer'],target_phrase:'7 inch'},
    {review_id:b.id,intent:'revision',message_ids:['answer'],target_phrase:'4 inch'},
  ]};
  assert.equal(naturalDecision(a,[a,b],messages,output).outcome,'approved');
  assert.equal(naturalDecision(b,[a,b],messages,output).outcome,'revision');
  assert.equal(naturalDecision(a,[a,b],[{...messages[0],text:'ya ok'}],output).outcome,'attention');
  assert.equal(naturalDecision(a,[a,b],[{...messages[0],reply_to:'message-b'}],output).outcome,'attention');
});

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

test("Acrylic handoff uses the projected task attachment, not a newer reference or an uncommitted edit", () => {
  const manual={id:'design',is_image:true,mime:'image/png',source:'Attachment task'};
  const photo={...manual,id:'other'};
  const detail={original_attachment:'design'};
  assert.equal(acrylicReviewPreview([photo,manual],detail),manual);
  assert.equal(acrylicReviewPreview([photo],detail),null);
  assert.equal(acrylicReviewPreview([{...manual,name:'REVIEW-REF-photo.png'}],detail),null);
  assert.equal(acrylicReviewPreview([manual],{...detail,selected:'private-version'}),null);
  assert.equal(acrylicReviewPreview([manual],{...detail,action:{operation:'manual',state:'running'}}),null);
});
test("Auto Review selects a unique latest task image and excludes revision references", () => {
  const original={id:'old',name:'print.jpg',is_image:true,at:'2030-05-18T22:00:00Z'};
  const edited={id:'edited',name:'manual.png',is_image:true,at:'2030-05-18T22:10:00Z'};
  const reference={...edited,id:'customer-photo',name:'REVIEW-REF-photo.jpg'};
  assert.equal(latestReviewImage([edited,original,reference])?.id,'edited');
  assert.equal(latestReviewImage([{...edited,at:original.at},original]),null);
  assert.equal(latestReviewImage([{...edited,at:''},original]),null);
  assert.match(reviewCopy('ORDER1','Edible',null,null,{revised:true,channel:'shopee'}),/Reply pada gambar terbaru/);
  assert.match(reviewCopy('ORDER1','Edible',null,null,{revised:true,channel:'whatsapp'}),/Click button/);
});

test("A revised preview requires positive reply context for the exact new message", () => {
  const target={id:'new-review',reference:'ORDER1',label:'Edible',providerIds:['new-preview','new-text'],sentAt:at};
  const old={...reply,reply_to:'old-preview',text:'Dah okay'};
  assert.equal(approvalForLatestPreview(target,[old.id],[old]),false);
  assert.equal(approvalForLatestPreview(target,[old.id],[{...old,reply_to:null}]),false);
  assert.equal(approvalForLatestPreview(target,[old.id],[{...old,reply_to:'new-preview'}]),true);
  assert.equal(approvalForLatestPreview(target,[old.id,'unlinked'],[
    {...old,reply_to:'new-preview'},{...old,id:'unlinked',reply_to:null},
  ]),false);
  assert.equal(approvalForLatestPreview(target,[old.id],[{...old,reply_to:'new-preview',button:'old-review:approve'}]),false);
  assert.equal(approvalForLatestPreview(target,[old.id],[{...old,reply_to:'new-preview',button:'new-review:approve'}]),true);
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
