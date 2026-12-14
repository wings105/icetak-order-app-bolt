import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { IconEye, IconX, IconPlus } from './Icons';

export type Art = { id: string; name: string; url: string };
export type StudioInfo = {
  updated: string;
  editable: boolean;
  required: boolean | null;
  images: Art[];
  route: string;
  held: boolean;
};

export function AcrylicViewer({
  tools,
  preview,
  original,
  label,
  images,
  onReady,
  onFail,
  onUpload,
  disabled,
}: {
  tools: ReactNode;
  preview: string;
  original: string;
  label: string;
  images: Art[];
  onReady: () => void;
  onFail: () => void;
  onUpload: () => void;
  disabled: boolean;
}) {
  const [comparison, compare] = useState('');
  const [zoom, setZoom] = useState(1);
  const dialog = useRef<HTMLDialogElement>(null);
  const [full, show] = useState('');
  const other = images.find((x) => x.id === comparison);
  function expand(url: string) {
    show(url);
    setZoom(1);
    dialog.current?.showModal();
  }
  return (
    <>
      <div className="ac-tools">
        {tools}
        {images.length > 0 && original && (
          <select aria-label="Banding design" value={other?.id || ''} onChange={(e) => compare(e.target.value)}>
            <option value="">Banding ({images.length})</option>
            {images.map((img, i) => (
              <option key={img.id} value={img.id}>
                {i + 1} · {img.name}
              </option>
            ))}
          </select>
        )}
        {original && (
          <button onClick={() => expand(original)}>
            <IconEye /> Zum
          </button>
        )}
      </div>
      <div className="ac-board">
        {original ? (
          <figure>
            <button className="acp-ai-artwork" onClick={() => expand(original)} aria-label="Besarkan design">
              <img
                key={preview}
                src={preview}
                alt={label}
                decoding="async"
                referrerPolicy="no-referrer"
                onLoad={onReady}
                onError={onFail}
              />
            </button>
            <figcaption>
              <span>{label}</span>
              <a href={original} target="_blank" rel="noreferrer">
                Buka asal ↗
              </a>
            </figcaption>
          </figure>
        ) : (
          <div className="ac-no-art">
            <svg width="56" height="56" fill="none" viewBox="0 0 56 56" aria-hidden="true">
              <rect x="8" y="8" width="40" height="40" rx="8" stroke="currentColor" strokeWidth="2" />
              <circle cx="21" cy="21" r="5" fill="currentColor" />
              <path d="M9 40l10-9 8 7 12-13 9 10" stroke="currentColor" strokeWidth="2" />
            </svg>
            <strong>Belum ada gambar design</strong>
            <button disabled={disabled} onClick={onUpload}>
              <IconPlus /> Upload gambar
            </button>
          </div>
        )}
        {other && original && (
          <figure>
            <button className="acp-ai-artwork" onClick={() => expand(other.url)}>
              <img src={other.url} alt={other.name} referrerPolicy="no-referrer" />
            </button>
            <figcaption>
              <span title={other.name}>Rujukan · {other.name}</span>
              <button onClick={() => compare('')}>Tutup</button>
            </figcaption>
          </figure>
        )}
      </div>
      <dialog ref={dialog} className="ac-zoom" onClose={() => show('')}>
        <div className="ac-row">
          <strong>Zum design</strong>
          <button disabled={zoom <= 1} onClick={() => setZoom(zoom - 0.5)}>
            −
          </button>
          <button onClick={() => setZoom(1)}>{zoom * 100}%</button>
          <button disabled={zoom >= 4} onClick={() => setZoom(zoom + 0.5)}>
            +
          </button>
          <button aria-label="Tutup zum" onClick={() => dialog.current?.close()}>
            <IconX />
          </button>
        </div>
        <div>
          {full && (
            <img
              src={full}
              referrerPolicy="no-referrer"
              style={{ width: zoom * 100 + '%', height: zoom * 100 + '%' }}
              alt="Design penuh"
              onClick={() => setZoom(zoom === 1 ? 2 : 1)}
            />
          )}
        </div>
      </dialog>
    </>
  );
}
