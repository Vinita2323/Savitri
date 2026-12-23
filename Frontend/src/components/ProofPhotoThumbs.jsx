import React, { useState } from 'react';
import { fileHref } from '../utils/fileUrl';
import { FilePreview } from '../modules/admin/employees/components/FilePreview';

/** Small previews of a purchase's proof photos; clicking one opens it full size inside the page. */
export default function ProofPhotoThumbs({ photos, size = 'h-10 w-10', className = '' }) {
  const [preview, setPreview] = useState(null);
  if (!photos?.length) return <span className="text-slate-300">—</span>;
  return (
    <span className="contents" onClick={(e) => e.stopPropagation()}>
    <div className={`flex flex-wrap gap-1.5 ${className}`} data-testid="proof-thumbs">
      {photos.map((ph, i) => (
        <a key={ph.url} href={fileHref(ph.url)} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return; e.preventDefault(); setPreview(i); }} title={ph.name || `Proof photo ${i + 1}`} className={`block shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 ${size}`}>
          <img src={fileHref(ph.url)} alt={ph.name || `Proof photo ${i + 1}`} loading="lazy" className="h-full w-full object-cover" />
        </a>
      ))}
    </div>
    {preview !== null && <FilePreview files={photos.map((p) => ({ ...p, kind: 'image' }))} index={preview} onIndex={setPreview} onClose={() => setPreview(null)} />}
    </span>
  );
}
