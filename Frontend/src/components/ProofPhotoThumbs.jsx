import React from 'react';
import { fileHref } from '../utils/fileUrl';

/** Small previews of a purchase's proof photos; clicking one opens it full size in a new tab. */
export default function ProofPhotoThumbs({ photos, size = 'h-10 w-10', className = '' }) {
  if (!photos?.length) return <span className="text-slate-300">—</span>;
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`} data-testid="proof-thumbs">
      {photos.map((ph, i) => (
        <a key={ph.url} href={fileHref(ph.url)} target="_blank" rel="noopener noreferrer" title={ph.name || `Proof photo ${i + 1}`} className={`block shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 ${size}`}>
          <img src={fileHref(ph.url)} alt={ph.name || `Proof photo ${i + 1}`} loading="lazy" className="h-full w-full object-cover" />
        </a>
      ))}
    </div>
  );
}
