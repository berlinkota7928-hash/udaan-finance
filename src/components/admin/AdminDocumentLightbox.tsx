import React, { useState } from 'react';
import { formatDate, formatINR } from '../../utils/formatters';
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Download,
  CheckCircle2,
  Unlock,
  FileText,
  Lock,
  UserCheck,
  Landmark,
  AlertTriangle,
} from 'lucide-react';

export interface LightboxDocumentInput {
  id: string;
  name: string;
  category: string;
  fileName: string;
  fileSize?: string;
  uploadedAt: string;
  status: string;
  fileDataUrl?: string;
  mimeType?: string;
  reviewNote?: string;
}

export interface LightboxBorrowerContext {
  fullName: string;
  mobile: string;
  email?: string;
  panNumber?: string;
  aadhaarLast4?: string;
  dob?: string;
  gender?: string;
  residenceType?: string;
  currentAddress?: string;
  city?: string;
  state?: string;
  pincode?: string;
  employmentType?: string;
  employerName?: string;
  monthlyIncome?: number;
  cibilScore?: number;
  bankName?: string;
  bankAccountLast4?: string;
  ifscCode?: string;
  pennyDropVerified?: boolean;
  applicationId?: string;
}

interface AdminDocumentLightboxProps {
  doc: LightboxDocumentInput;
  borrower: LightboxBorrowerContext;
  onClose: () => void;
  onVerifyAndLock?: (reviewNote?: string) => void;
  onEnableReupload?: (reviewNote?: string) => void;
}

export const AdminDocumentLightbox: React.FC<AdminDocumentLightboxProps> = ({
  doc,
  borrower,
  onClose,
  onVerifyAndLock,
  onEnableReupload,
}) => {
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [note, setNote] = useState<string>(doc.reviewNote || '');

  const dataUrl = doc.fileDataUrl;
  const isPdf =
    Boolean(dataUrl) &&
    (doc.mimeType === 'application/pdf' ||
      dataUrl?.startsWith('data:application/pdf') ||
      doc.fileName.toLowerCase().endsWith('.pdf'));
  const isImage =
    Boolean(dataUrl) &&
    !isPdf &&
    (doc.mimeType?.startsWith('image/') || dataUrl?.startsWith('data:image/'));

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 w-full max-w-6xl rounded-2xl border border-slate-300 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Top Bar */}
        <div className="bg-slate-950 text-white px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/30 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-black text-[10px] uppercase">
                Document Inspector
              </span>
              <span className="font-mono text-xs text-slate-300 truncate">{doc.category}</span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  doc.status === 'Verified'
                    ? 'bg-emerald-600 text-white'
                    : doc.status === 'Re-upload Requested'
                    ? 'bg-rose-600 text-white'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                }`}
              >
                {doc.status}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-extrabold text-white truncate mt-0.5">
              {doc.name} — <span className="font-mono text-amber-300">{doc.fileName}</span>{' '}
              {doc.fileSize ? `(${doc.fileSize})` : ''}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {isImage && (
              <>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 py-1 text-[11px] font-mono font-bold text-amber-300 bg-slate-900 rounded border border-slate-700">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1"
                  title="Zoom In"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1"
                  title="Rotate 90°"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Rotate</span>
                </button>
              </>
            )}

            {dataUrl && (
              <a
                href={dataUrl}
                download={doc.fileName || 'client-document'}
                className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </a>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              aria-label="Close Document Inspector"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body: Left Document Canvas + Right Borrower KYC Cross-Check */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 overflow-y-auto">
          {/* Left Preview Pane */}
          <div className="lg:col-span-8 bg-slate-100 dark:bg-slate-950 p-4 flex items-center justify-center min-h-[340px] lg:min-h-[520px] overflow-auto border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800">
            {isImage && dataUrl ? (
              <div className="overflow-auto max-w-full max-h-[70vh] flex items-center justify-center p-2">
                <img
                  src={dataUrl}
                  alt={doc.name}
                  style={{
                    transform: `scale(${zoom}) rotate(${rotation}deg)`,
                    transformOrigin: 'center center',
                  }}
                  className="max-w-full max-h-[66vh] object-contain rounded-xl shadow-lg border border-slate-300 dark:border-slate-700 transition-transform duration-150"
                />
              </div>
            ) : isPdf && dataUrl ? (
              <div className="w-full h-full flex flex-col gap-2">
                <iframe
                  src={dataUrl}
                  title={doc.name}
                  className="w-full h-[64vh] rounded-xl border border-slate-300 dark:border-slate-700 bg-white"
                />
                <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                  If PDF preview is blocked by your browser, use the yellow <strong>Download</strong> button above to open it directly.
                </p>
              </div>
            ) : (
              <div className="max-w-md text-center space-y-3 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700">
                <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
                  {doc.status === 'Not Uploaded' ? (
                    <AlertTriangle className="w-6 h-6" />
                  ) : (
                    <FileText className="w-6 h-6" />
                  )}
                </div>
                <strong className="text-sm font-extrabold text-slate-900 dark:text-white block">
                  {doc.status === 'Not Uploaded'
                    ? 'Client Has Not Uploaded This Document Yet'
                    : 'Document Metadata Recorded (No Image Preview Attached)'}
                </strong>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {doc.status === 'Not Uploaded'
                    ? 'Send the "Ask Docs" WhatsApp template to request Aadhaar / PAN / Bank Statement upload.'
                    : `File "${doc.fileName}" (${doc.fileSize || 'File'}) was recorded without an inline preview (e.g. PDF larger than 520 KB or legacy upload). Click "Enable Re-upload" below if you need the client to re-upload a clear Aadhaar/PAN photo.`}
                </p>
              </div>
            )}
          </div>

          {/* Right Side-by-Side Borrower KYC Details & Verify Actions */}
          <div className="lg:col-span-4 p-4 sm:p-5 bg-white dark:bg-slate-900 flex flex-col justify-between gap-4 text-xs overflow-y-auto">
            <div className="space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
                <UserCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                    Cross-Check Borrower KYC Details
                  </h4>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                    Match photo/PDF details with submitted form fields
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 col-span-2">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    Full Legal Name &amp; Mobile
                  </span>
                  <strong className="text-sm font-extrabold text-slate-900 dark:text-white block">
                    {borrower.fullName}
                  </strong>
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    +91 {borrower.mobile} {borrower.email ? `· ${borrower.email}` : ''}
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    PAN Card No.
                  </span>
                  <strong className="font-mono text-xs font-black text-slate-900 dark:text-white">
                    {borrower.panNumber || 'Not Linked'}
                  </strong>
                </div>

                <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                  <span className="text-[10px] uppercase font-bold text-amber-800 dark:text-amber-300 block">
                    Aadhaar Last 4
                  </span>
                  <strong className="font-mono text-xs font-black text-slate-900 dark:text-white">
                    {borrower.aadhaarLast4 ? `XXXX-XXXX-${borrower.aadhaarLast4}` : 'Not Entered'}
                  </strong>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    DOB / Gender
                  </span>
                  <strong className="text-xs font-bold text-slate-900 dark:text-white">
                    {borrower.dob || '—'} {borrower.gender ? `· ${borrower.gender}` : ''}
                  </strong>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    Income / CIBIL
                  </span>
                  <strong className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                    {borrower.monthlyIncome ? `${formatINR(borrower.monthlyIncome)}/m` : '—'} ·{' '}
                    {borrower.cibilScore || '—'}
                  </strong>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 col-span-2">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    Residence &amp; Verified PIN Address
                  </span>
                  <strong className="text-xs font-bold text-slate-900 dark:text-white block">
                    {borrower.currentAddress ||
                      `${borrower.city || ''}${borrower.state ? `, ${borrower.state}` : ''}${
                        borrower.pincode ? ` - ${borrower.pincode}` : ''
                      }` ||
                      'Address pending'}
                  </strong>
                  {borrower.residenceType && (
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      Residence Type: {borrower.residenceType}
                    </span>
                  )}
                </div>

                {(borrower.bankName || borrower.bankAccountLast4 || borrower.ifscCode) && (
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 col-span-2">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                        <Landmark className="w-3 h-3 text-emerald-600" />
                        <span>Disbursal Bank Account</span>
                      </span>
                      {borrower.pennyDropVerified && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[9px] font-black">
                          Penny-Drop ✓
                        </span>
                      )}
                    </div>
                    <strong className="font-mono text-xs font-bold text-slate-900 dark:text-white block mt-0.5">
                      {borrower.bankName || 'Bank'}{' '}
                      {borrower.bankAccountLast4 ? `**${borrower.bankAccountLast4}` : ''} ·{' '}
                      {borrower.ifscCode || ''}
                    </strong>
                  </div>
                )}
              </div>

              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                Uploaded: {formatDate(doc.uploadedAt)}
                {borrower.applicationId ? ` · File ${borrower.applicationId}` : ''}
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                  Admin Verification Remark (Optional)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Aadhaar & PAN photo matched clearly"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {(onVerifyAndLock || onEnableReupload) && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                {onVerifyAndLock && (
                  <button
                    type="button"
                    onClick={() => onVerifyAndLock(note.trim() || undefined)}
                    className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    {doc.status === 'Verified' ? (
                      <Lock className="w-4 h-4" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    <span>
                      {doc.status === 'Verified'
                        ? 'Already Verified & Locked ✓'
                        : 'Verify & Mark Verified ✓'}
                    </span>
                  </button>
                )}

                {onEnableReupload && (
                  <button
                    type="button"
                    onClick={() => onEnableReupload(note.trim() || undefined)}
                    className="w-full py-2 px-4 rounded-xl bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Unlock / Enable Client Re-upload</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
