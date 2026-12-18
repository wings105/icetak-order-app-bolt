/** Pure edit rules for one preview. The caller authenticates the sender,
 * scopes messages to the active review and persists state before sending. */
type Message = {
  id: string; text?: string; button?: string; type?: string;
  timestamp: string; received_at?: string; reply_to?: string;
};
type Delivery = { key: string; receipt?: string; sentAt?: number };
export type EditSession = {
  prompt: Delivery;
  reminder: Delivery;
  examined: string[];
  summary?: string[];
};

export function beginEdit(makeId: () => string): EditSession {
  return { prompt: { key: makeId() }, reminder: { key: makeId() }, examined: [] };
}

export function editIntent(m: Message, review: string, previews: string[], unique: boolean) {
  if (m.button) return m.button === review + ':revise' && !!m.reply_to && previews.includes(m.reply_to);
  if (m.type === 'image' || (m.reply_to ? !previews.includes(m.reply_to) : !unique)) return false;
  // Fast path only for a standalone request with no correction.
  return /^(?:minta ubah|request edit|(?:nak|boleh) (?:edit|ubah)(?: ke)?)[.!?\s]*$/iu.test(m.text?.trim() || '');
}

/** Scope a batch before intent recognition. A reply to a follow-up is useful
 * as edit evidence, but its ID never becomes an approval target. */
export function editBatch<T extends Message>(
  batch: T[], review: string, previews: string[], interactive: boolean, session?: EditSession,
) {
  const promptIds = [session?.prompt.receipt,session?.reminder.receipt].filter((id):id is string => !!id);
  const threads = [...previews,...promptIds];
  const messages = batch.filter(m => m.button
    ? interactive && !!m.reply_to && previews.includes(m.reply_to) &&
      (m.button === review + ':approve' || m.button === review + ':revise')
    : !m.reply_to || threads.includes(m.reply_to));
  return { messages, threads };
}

export function editStep(session: EditSession, messages: Message[], now: number) {
  // A later approval cannot undo an edit hold for this version. An earlier
  // approval in the same burst is superseded by the request that followed it.
  const lastButton = messages.filter(m => m.button).at(-1);
  if (lastButton?.button?.endsWith(':approve')) return { action: 'attention' } as const;
  const known = new Set(session.examined);
  const times = messages.filter(m => !known.has(m.id) && !m.button)
    .map(m => Date.parse(m.received_at || m.timestamp));
  if (times.length) {
    if (times.some(t => !Number.isFinite(t))) return { action: 'attention' } as const;
    // Allow one minute from the first detail and 15 seconds after a late addition.
    const due = Math.max(Math.min(...times) + 60000, Math.max(...times) + 15000);
    if (now < due) return { action: 'collect', due } as const;
    return { action: 'classify' } as const;
  }
  if (!session.prompt.receipt) return { action: 'prompt' } as const;
  if (!session.reminder.receipt && session.prompt.sentAt != null &&
      now >= session.prompt.sentAt + 900000) return { action: 'reminder' } as const;
  return { action: 'wait' } as const;
}

/** Reserve both stable send keys before the first outbound attempt. */
export async function askForEdit(
  session: EditSession, action: 'prompt' | 'reminder',
  io: {
    now: () => number;
    persist: (state: EditSession) => Promise<void>;
    stillCurrent: () => Promise<boolean>;
    send: (kind: 'prompt' | 'reminder', key: string) => Promise<string>;
  },
) {
  if (session.summary || session[action].receipt) return;
  if (action === 'reminder' && editStep(session, [], io.now()).action !== 'reminder') return;
  await io.persist(session);
  if (!await io.stillCurrent()) return;
  const receipt = await io.send(action, session[action].key);
  if (!receipt) throw Error('review_edit_unconfirmed');
  const sent = { ...session[action], receipt, sentAt: io.now() };
  await io.persist({ ...session, [action]: sent });
  session[action] = sent;
}

const prefixes = {
  name: 'Tukar nama kepada ',
  date: 'Tukar tarikh kepada ',
  wording: 'Tukar ayat kepada ',
  other: '',
};

export type Change = {
  message_id: string;
  kind: keyof typeof prefixes | 'font_reference' | 'image_reference';
  quote: string;
};

/** Reject the entire summary if even one line has no matching source.
 * Only customer wording and fixed labels can appear on the receipt. */
export function editSummary(changes: unknown, messages: Message[], evidence: string[], verifiedImages: string[]) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 8) return null;
  const allowed = new Set(evidence);
  const byId = new Map(messages.filter(m => allowed.has(m.id)).map(m => [m.id, m]));
  const photo = verifiedImages.some(id => byId.get(id)?.type === 'image');
  const lines = new Set<string>();
  for (const change of changes as Change[]) {
    const m = byId.get(change?.message_id);
    if (!m || m.button || typeof change.quote !== 'string') return null;
    const { kind, quote } = change;
    if (kind === 'image_reference') {
      if (m.type !== 'image' || !verifiedImages.includes(m.id) || quote !== '') return null;
      lines.add('Gambar rujukan dilampirkan');
      continue;
    }
    if (!quote.trim() || quote.length > 180 || !m.text?.includes(quote) ||
        /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(quote)) return null;
    if (kind === 'font_reference') {
      if (!photo || !/(font|tulisan|huruf)/iu.test(quote)) return null;
      lines.add('Tukar font mengikut gambar rujukan');
    } else {
      if (!Object.hasOwn(prefixes, kind)) return null;
      lines.add(prefixes[kind] + quote.trim());
    }
  }
  // A photo without an instruction is a reason to ask, not to guess.
  if (lines.size === 1 && lines.has('Gambar rujukan dilampirkan')) return null;
  const list = [...lines];
  return list.join('\n').length <= 550 ? list : null;
}

/** Require explicit, grounded instructions before the caller can commit a
 * revision. The classifier cannot turn a pending edit into an approval. */
export function resolveEdit(input: {
  holding: boolean;
  intent: 'waiting' | 'attention' | 'approved' | 'revision';
  status?: string;
  evidence: string[];
  messages: Message[];
  verifiedImages: string[];
  changes: unknown;
  targetConfirmed: boolean;
}) {
  if (input.intent === 'approved') {
    return input.holding || input.verifiedImages.length
      ? { action:'attention' } as const : { action:'approve' } as const;
  }
  if (input.intent === 'attention') return { action:'attention' } as const;
  if (input.intent === 'waiting') return { action:input.holding ? 'collect' : 'wait' } as const;
  if (input.status === 'needs_details') return { action:'collect' } as const;
  if (!input.targetConfirmed || input.status !== 'complete') return { action:'attention' } as const;
  const lines = editSummary(input.changes,input.messages,input.evidence,input.verifiedImages);
  if (!lines) return { action:'attention' } as const;
  return { action:'revision', summary:lines } as const;
}
