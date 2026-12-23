import React, { useState } from 'react';
import { FileText, X } from 'lucide-react';
import { fileHref } from '../utils/fileUrl';
import { FilePreview } from '../modules/admin/employees/components/FilePreview';

/** The bills attached to a purchase, one link per file. `onRemove` adds a remove button beside each. */
export default function BillLinks({ files, onRemove, disabled = false, linkTestId, className = '' }) {
  const [preview, setPreview] = useState(null); // index of the file shown inside the page
  if (!files?.length) return <span className="text-slate-300">—</span>;
  return (
    <span className="contents" onClick={(e) => e.stopPropagation()}>
    <ul className={`m-0 flex list-none flex-col gap-1 p-0 ${className}`} data-testid="bill-links">
      {files.map((f, i) => (
        <li key={f.url} className="flex items-center gap-1.5">
          <a data-testid={linkTestId} href={fileHref(f.url)} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return; e.preventDefault(); setPreview(i); }} title={f.name} className="inline-flex min-w-0 items-center gap-1 text-xs font-semibold text-[#2563eb] no-underline hover:underline">
            <FileText size={13} className="shrink-0" />
            <span className="max-w-[160px] truncate">{f.name || `File ${i + 1}`}</span>
          </a>
          {onRemove && (
            <button type="button" data-testid="bill-remove" aria-label={`Remove ${f.name || `file ${i + 1}`}`} title="Remove" disabled={disabled} onClick={() => onRemove(f)} className="flex shrink-0 cursor-pointer rounded-full border-none bg-transparent p-0.5 text-slate-400 hover:text-rose-600 disabled:opacity-40">
              <X size={12} />
            </button>
          )}
        </li>
      ))}
    </ul>
    {preview !== null && <FilePreview files={files} index={preview} onIndex={setPreview} onClose={() => setPreview(null)} />}
    </span>
  );
}
