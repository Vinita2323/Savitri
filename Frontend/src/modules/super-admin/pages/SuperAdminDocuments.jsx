import React from 'react';
import { Navigate, useParams } from 'react-router-dom';
import YourDocuments from '../../../components/YourDocuments';
import { documentPageBySlug } from '../../../utils/documentPages';
import { useDocumentSections } from '../../../hooks/useDocumentSections';

/** One "My Documents" page (all documents, or one dynamic section). Private to the signed-in account. */
export const SuperAdminDocuments = () => {
  const { type } = useParams();
  const { activePages, loaded, refresh } = useDocumentSections();
  const slug = type || 'all';
  const page = documentPageBySlug(slug, activePages);

  if (!page && !loaded) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        Loading section…
      </div>
    );
  }
  if (!page) return <Navigate to="/super-admin/documents/all" replace />;

  return (
    <div className="space-y-4 pb-10" data-testid={`documents-page-${page.slug}`}>
      <YourDocuments
        key={page.slug}
        categories={page.categories}
        title={page.title}
        subtitle={page.hint ? `Private: only you can see these. ${page.hint}.` : ''}
        onSectionsChanged={refresh}
      />
    </div>
  );
};

export default SuperAdminDocuments;
