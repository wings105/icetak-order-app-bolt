import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { safeClickUpFile, type ClickUpAttachment, type ClickUpResult } from '../lib/inboxClickUp';

function Artwork({ attachment }: { attachment: ClickUpAttachment }) {
 const [failedUrl, setFailedUrl] = useState('');
 const url = safeClickUpFile(attachment.url);
 const isImage = Boolean(safeClickUpFile(attachment.preview_url));
 if (!url) return null;
 return <a href={url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
  {isImage && (failedUrl === url
   ? <span className="block px-2 pt-2 text-[10px] text-[var(--text-secondary)]">Klik untuk buka gambar asal di ClickUp.</span>
   : <img src={url} alt={attachment.name || 'Artwork ClickUp'} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailedUrl(url)} className="max-h-48 w-full bg-[var(--surface-muted)] object-contain"/>)}
  <span className="flex items-center gap-1.5 px-2 py-1.5 text-[10px] text-[var(--accent)]">
   {attachment.ai_generated && <span className="shrink-0 rounded bg-violet-500/15 px-1.5 py-0.5 font-semibold text-violet-700 dark:text-violet-300">Artwork AI</span>}
   <span className="min-w-0 flex-1 truncate" title={attachment.name}>{attachment.name || 'Buka fail'}</span><ExternalLink size={10} className="shrink-0"/>
  </span>
 </a>;
}

export function InboxClickUpArtwork({ options }: { options: ClickUpResult }) {
 const review = options.review_customer;
 const color = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(review?.color || '') ? review?.color ?? undefined : undefined;
 const attachments = options.attachments || [];
 return <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-2">
  <div className="flex flex-wrap items-center justify-between gap-1.5">
   <span className="text-[10px] font-semibold text-[var(--text-secondary)]">Review Customer</span>
   <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text)]">
    {color && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }}/>}
    {review?.name || (review?.available ? 'Belum ditetapkan' : 'Tidak tersedia')}
   </span>
  </div>
  <h3 className="text-[11px] font-semibold">Attachment ClickUp ({attachments.length})</h3>
  {attachments.length ? <div className="space-y-1.5">{attachments.map(attachment => <Artwork key={attachment.id} attachment={attachment}/>)}</div> : <p className="text-[10px] text-[var(--text-secondary)]">Belum ada attachment untuk task ini.</p>}
 </div>;
}
