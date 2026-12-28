import { useCallback, useEffect, useMemo, useState } from 'react';
import adminDocumentService, { DOCUMENT_SECTIONS_EVENT } from '../services/adminDocumentService';
import { DOCUMENT_PAGES, withAllDocumentsPage } from '../utils/documentPages';

const FALLBACK_SECTIONS = DOCUMENT_PAGES.slice(1).map((p, i) => ({
  ...p,
  order: i + 1,
  isActive: true,
  docCount: 0,
}));

/** Loads the signed-in admin's customizable "My Documents" sections and refreshes on changes. */
export function useDocumentSections() {
  const [sections, setSections] = useState(FALLBACK_SECTIONS);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const data = await adminDocumentService.listSections();
      if (Array.isArray(data?.sections)) {
        setSections(data.sections);
      }
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load document sections.');
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    refresh();
    const handler = () => { refresh(); };
    window.addEventListener(DOCUMENT_SECTIONS_EVENT, handler);
    return () => window.removeEventListener(DOCUMENT_SECTIONS_EVENT, handler);
  }, [refresh]);

  const activePages = useMemo(() => withAllDocumentsPage(sections), [sections]);

  return { sections, activePages, loaded, error, refresh };
}

export default useDocumentSections;
