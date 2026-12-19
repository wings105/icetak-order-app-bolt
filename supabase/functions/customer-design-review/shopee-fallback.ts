import { reviewNotice, REVIEW_NOTICE_ID } from '../_shared/review-route.ts';

type Row = Record<string, any>;

// Only read-only operations may yield a fallback. A timeout, provider failure,
// missing receipt or a result of action=send is never an alternative route.
const unavailable = new Set([
  'conversation_not_verified', 'whatsapp_id_unverified', 'whatsapp_phone_unverified',
  'whatsapp_review_opt_in_required', 'whatsapp_review_permission_revoked',
  'whatsapp_review_template_required', 'whatsapp_review_template_layout',
  'whatsapp_review_template_unverified',
]);
export function safeRefusal(result: Row) {
  return result?.ok === false && result.provider_ids == null &&
    !result.provider_message_id && unavailable.has(result.reason);
}

export function initialShopeeReview(job: Row, order: Row, previous: unknown) {
  const buyer = order.shopeeIdentity;
  return order.shopee === true && [buyer?.shop_id, buyer?.buyer_user_id]
    .every(v => typeof v === 'string' && /^[1-9]\d{0,14}$/.test(v)) &&
    job.state === 'dispatching' && !previous && !job.previous_review_id && !job.channel &&
    !job.conversation_id && !job.attachment_id && !job.sent_at && !job.provider_ids?.length &&
    !job.reply_id && !job.resolved_at && !job.cutoff_printing_at && !job.reason;
}

export function fallbackLabels(task: Row) {
  const notice = reviewNotice(task);
  const field = task.custom_fields?.find((f:Row) => f.id === REVIEW_NOTICE_ID);
  if (!notice || !notice.values.includes(notice.choices.whatsapp) ||
      notice.values.includes(notice.choices.shopee) || field.type_config.options.some((o:Row) =>
        notice.values.includes(o.id) && /^(?:manual|no)\s+review$/i.test(String(o.label || o.name).trim()))) {
    throw Error('review_fallback_notice_held');
  }
  return notice.values.map(v => v === notice.choices.whatsapp ? notice.choices.shopee : v);
}
