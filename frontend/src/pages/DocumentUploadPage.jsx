import { useEffect, useState } from 'react';
import FileUpload from '../components/FileUpload';
import Button from '../components/Button';
import Select from '../components/Select';
import TextInput from '../components/TextInput';
import { apiFetch } from '../lib/apiClient';
import './DocumentUploadPage.css';

// Matches backend/src/services/documentService.js's DOCUMENT_TYPES enum
// exactly — the backend rejects any value not in this list with a 400.
const DOCUMENT_TYPES = [
  { value: 'passport', label: 'Passport' },
  { value: 'visa_form', label: 'Visa Application Form' },
  { value: 'supporting_document', label: 'Supporting Document' },
  { value: 'identification', label: 'Other Identification' },
  { value: 'financial_record', label: 'Financial Record' },
  { value: 'other', label: 'Other' },
];

function formatExpiration(isoDateString) {
  if (!isoDateString) return null;
  return new Date(isoDateString).toLocaleDateString();
}

const DOCUMENT_TYPE_LABELS = Object.fromEntries(DOCUMENT_TYPES.map((t) => [t.value, t.label]));

export default function DocumentUploadPage() {
  // One documentType applies to the whole upload session rather than
  // per-file, since FileUpload's onUpload only receives the file itself.
  // Good enough for now; a per-file type picker would need a FileUpload
  // prop change, which felt like more scope than this fix needed.
  const [documentType, setDocumentType] = useState('passport');
  const [expirationDate, setExpirationDate] = useState('');
  const [documents, setDocuments] = useState([]);
  const [loadingDocuments, setLoadingDocuments] = useState(true);
  const [busyId, setBusyId] = useState(null); // document being opened or deleted
  const [actionError, setActionError] = useState('');

  async function loadDocuments() {
    setLoadingDocuments(true);
    try {
      const data = await apiFetch('/api/documents');
      setDocuments(data?.documents || []);
    } catch (err) {
      console.error('Failed to load documents:', err);
    } finally {
      setLoadingDocuments(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- canonical fetch-on-mount; loadDocuments is also reused standalone after a successful upload.
    loadDocuments();
  }, []);

  async function uploadDocument(file) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('documentType', documentType);
    if (expirationDate) {
      formData.append('expirationDate', expirationDate);
    }

    // apiFetch handles getting the Firebase ID token and setting the
    // Authorization header; FormData as the body means the browser sets
    // the multipart Content-Type (with boundary) automatically — don't
    // set it manually here, that would break the upload.
    await apiFetch('/api/documents', {
      method: 'POST',
      body: formData,
    });

    await loadDocuments();
  }

  // Files are private in Firebase Storage, so each Open asks the backend
  // for a short-lived signed link (GET /api/documents/:id, valid 15 min).
  // The tab is opened before the request so pop-up blockers allow it.
  async function openDocument(doc) {
    setActionError('');
    setBusyId(doc.id);
    const tab = window.open('', '_blank');
    try {
      const data = await apiFetch(`/api/documents/${doc.id}`);
      const downloadUrl = data?.document?.downloadUrl;
      if (!downloadUrl) throw new Error('No download link was returned.');
      if (tab) {
        tab.location.href = downloadUrl;
      } else {
        window.location.assign(downloadUrl);
      }
    } catch (err) {
      tab?.close();
      setActionError(`Couldn't open ${doc.fileName}: ${err.message}`);
    } finally {
      setBusyId(null);
    }
  }

  async function deleteDocument(doc) {
    if (!window.confirm(`Delete ${doc.fileName}? This can't be undone.`)) return;
    setActionError('');
    setBusyId(doc.id);
    try {
      await apiFetch(`/api/documents/${doc.id}`, { method: 'DELETE' });
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
    } catch (err) {
      setActionError(`Couldn't delete ${doc.fileName}: ${err.message}`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="document-upload-page">
      <h1 className="document-upload-page__title">Your documents</h1>
      <p className="document-upload-page__description">
        Add your passport scan and any other supporting documents. We accept PDF, JPEG, and PNG
        files up to 10MB.
      </p>

      <Select
        label="Document type"
        value={documentType}
        onChange={setDocumentType}
        options={DOCUMENT_TYPES}
      />

      <TextInput
        label="Expiration date (optional)"
        type="date"
        value={expirationDate}
        onChange={setExpirationDate}
      />

      <FileUpload
        label="Drag your documents here, or browse to upload"
        acceptedFileTypes={['application/pdf', 'image/jpeg', 'image/png']}
        maxFileSizeMB={10}
        multiple={true}
        onUpload={uploadDocument}
      />

      <h2 className="document-list-heading">Saved documents</h2>
      {actionError && (
        <p role="alert" className="error-message">
          {actionError}
        </p>
      )}
      {loadingDocuments ? (
        <p className="loading-message">Loading...</p>
      ) : documents.length === 0 ? (
        <p className="placeholder-note">No documents uploaded yet.</p>
      ) : (
        <ul className="document-list">
          {documents.map((doc) => (
            <li key={doc.id} id={`doc-${doc.id}`} className="document-list-item">
              <div className="document-list-item__info">
                <span className="document-list-item__name">{doc.fileName}</span>
                <span className="document-list-item__meta">
                  {[
                    DOCUMENT_TYPE_LABELS[doc.documentType],
                    doc.uploadedAt && `Uploaded ${formatExpiration(doc.uploadedAt)}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {doc.expirationDate && (
                  <span className="document-list-item__expiration">
                    Expires {formatExpiration(doc.expirationDate)}
                  </span>
                )}
              </div>
              <div className="document-list-item__actions">
                <Button
                  label={busyId === doc.id ? 'Working...' : 'Open'}
                  onClick={() => openDocument(doc)}
                  disabled={busyId === doc.id}
                />
                <Button
                  label="Delete"
                  variant="secondary"
                  onClick={() => deleteDocument(doc)}
                  disabled={busyId === doc.id}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
