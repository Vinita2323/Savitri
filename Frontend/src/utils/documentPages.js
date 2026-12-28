import {
  Award,
  Briefcase,
  Building2,
  Car,
  FileText,
  FolderOpen,
  HeartPulse,
  Home,
  IdCard,
  Landmark,
  MapPinned,
  Phone,
  Receipt,
  Scale,
  Shield,
} from 'lucide-react';

export const ALL_DOCUMENTS_PAGE = {
  slug: 'all',
  label: 'All Documents',
  title: 'All Documents',
  categories: null,
  icon: 'all',
};

/** Default fallback pages (used while sections load from the server). */
export const DOCUMENT_PAGES = [
  ALL_DOCUMENTS_PAGE,
  { slug: 'identity', label: 'Identity Documents', title: 'Identity Documents', categories: ['Identity proof', 'Passport', 'Driving licence'], hint: 'Aadhaar, voter ID, passport, driving licence', icon: 'id' },
  { slug: 'address', label: 'Address Proof', title: 'Address Proof', categories: ['Address proof'], hint: 'Utility bill, rent agreement, bank statement', icon: 'address' },
  { slug: 'tax', label: 'Tax Documents', title: 'Tax Documents', categories: ['PAN / Tax'], hint: 'PAN card, GST, income tax papers', icon: 'tax' },
  { slug: 'bank', label: 'Bank Documents', title: 'Bank Documents', categories: ['Bank'], hint: 'Cancelled cheque, passbook, account details', icon: 'bank' },
  { slug: 'legal', label: 'Legal & Agreements', title: 'Legal & Agreements', categories: ['Legal / Agreement'], hint: 'Contracts, agreements, licences', icon: 'legal' },
  { slug: 'insurance', label: 'Insurance & Medical', title: 'Insurance & Medical', categories: ['Insurance / Medical'], hint: 'Health and life insurance, medical records', icon: 'insurance' },
  { slug: 'emergency', label: 'Emergency Contacts', title: 'Emergency Contacts', categories: ['Emergency contact'], hint: 'Emergency contact details and papers', icon: 'emergency' },
  { slug: 'other', label: 'Other Documents', title: 'Other Documents', categories: ['Other'], hint: 'Anything else you want to keep safe', icon: 'file' },
];

export const DOC_ICON_COMPONENTS = {
  all: FolderOpen,
  folder: FolderOpen,
  file: FileText,
  id: IdCard,
  identity: IdCard,
  address: MapPinned,
  tax: Receipt,
  bank: Landmark,
  legal: Scale,
  insurance: HeartPulse,
  emergency: Phone,
  briefcase: Briefcase,
  shield: Shield,
  award: Award,
  home: Home,
  car: Car,
  building: Building2,
  receipt: Receipt,
  other: FileText,
};

export const DOC_ICON_OPTIONS = [
  { key: 'folder', label: 'Folder' },
  { key: 'file', label: 'Document' },
  { key: 'id', label: 'ID Card' },
  { key: 'address', label: 'Address' },
  { key: 'tax', label: 'Tax / Bill' },
  { key: 'bank', label: 'Bank' },
  { key: 'legal', label: 'Legal' },
  { key: 'insurance', label: 'Medical' },
  { key: 'emergency', label: 'Contact' },
  { key: 'briefcase', label: 'Business' },
  { key: 'shield', label: 'Security' },
  { key: 'award', label: 'Certificate' },
  { key: 'home', label: 'Property' },
  { key: 'car', label: 'Vehicle' },
  { key: 'building', label: 'Office' },
];

export const getDocumentIcon = (iconKey, slug) =>
  DOC_ICON_COMPONENTS[iconKey] || DOC_ICON_COMPONENTS[slug] || FileText;

export const documentPageBySlug = (slug, pages = DOCUMENT_PAGES) =>
  pages.find((p) => p.slug === slug);

export const withAllDocumentsPage = (sections = []) => [
  ALL_DOCUMENTS_PAGE,
  ...sections.filter((s) => s.isActive !== false).map((s) => ({
    ...s,
    title: s.title || s.label,
    categories: Array.isArray(s.categories) && s.categories.length ? s.categories : [s.label],
  })),
];
