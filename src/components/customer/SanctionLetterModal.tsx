import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LoanApplication } from '../../types/loan';
import { formatINR, formatDateOnly, getPartnerBrandMeta } from '../../utils/formatters';
import { getWebsiteConfig } from '../../utils/storage';
import {
  isZeroProcessingFeeActive,
  sanitizeCustomerCopy,
  shouldShowPartners,
  shouldShowRbi,
} from '../../utils/presentationFilter';
import {
  buildVerificationChecksum,
  computeInterestScheduleMeta,
  computeKfsAndSchedule,
  deriveLoanAccountId,
  deriveUniqueQrToken,
  downloadOfflineHdDocument,
} from '../../utils/hdDocumentGenerator';
import { PartnerLogo } from '../common/BankLogos';
import { UdaanQrPassSvg } from '../common/UdaanQrPassSvg';
import {
  X,
  Printer,
  Download,
  ShieldCheck,
  CheckCircle2,
  Award,
  BadgeCheck,
  Lock,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  ScanSearch,
} from 'lucide-react';

interface SanctionLetterModalProps {
  application: LoanApplication;
  onClose: () => void;
}

const MIN_ZOOM = 0.7;
const MAX_ZOOM = 2.0;
const ZOOM_STEP = 0.25;
const ZOOM_PRESETS = [0.75, 1, 1.5, 2];

export const SanctionLetterModal: React.FC<SanctionLetterModalProps> = ({
  application,
  onClose,
}) => {
  const [cms, setCms] = useState(() => getWebsiteConfig());
  const [downloadedToast, setDownloadedToast] = useState<boolean>(false);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [docSize, setDocSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const docCanvasRef = useRef<HTMLDivElement | null>(null);

  const handleZoomIn = () =>
    setZoomLevel((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
  const handleZoomOut = () =>
    setZoomLevel((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))));
  const handleResetZoom = () => setZoomLevel(1);

  useEffect(() => {
    document.body.classList.add('udaan-printing-modal');
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoomLevel((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        setZoomLevel((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))));
      } else if (e.key === '0') {
        e.preventDefault();
        setZoomLevel(1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.classList.remove('udaan-printing-modal');
      window.removeEventListener('vittriddhi_storage_update', sync);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    const el = docCanvasRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (w > 0 && h > 0) {
        setDocSize({ width: w, height: h });
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => measure());
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [cms, application.id, application.status]);

  const { customer, loanRequest, assignedPartner, partnerRefNumber, sanctionDetails } = application;
  const showPartners = shouldShowPartners(cms);
  const showRbi = shouldShowRbi(cms);
  const zeroFee = isZeroProcessingFeeActive(cms);
  const brandMeta = getPartnerBrandMeta(assignedPartner);
  const deskDisplayName =
    !showPartners || assignedPartner === 'Unassigned' ? cms.companyLegalName : brandMeta.name;
  const deskDisplayTag = !showPartners
    ? cms.companyLegalName
    : sanitizeCustomerCopy(brandMeta.tag, cms);
  const kfs = computeKfsAndSchedule(application, cms);

  const isSanctioned = Boolean(
    sanctionDetails && (application.status === 'approved' || application.status === 'disbursed')
  );
  const isDisbursed = application.status === 'disbursed';

  const docRef = sanctionDetails?.sanctionLetterNo || `SANC/${application.id}`;
  const loanAccountId = deriveLoanAccountId(application);
  const scheduleMeta = computeInterestScheduleMeta(application);
  const checksum = buildVerificationChecksum(application);
  const qrToken = deriveUniqueQrToken(`${application.id}-${loanAccountId}`);
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://www.udaanloan.in';
  const sanctionVerifyUrl = `${origin}/?verify=${encodeURIComponent(qrToken)}`;

  const handlePrintPdf = () => {
    if (!isSanctioned) return;
    window.print();
  };

  const handleDownloadOfflineFile = () => {
    if (!isSanctioned) return;
    downloadOfflineHdDocument(application, cms);
    setDownloadedToast(true);
    setTimeout(() => setDownloadedToast(false), 3000);
  };

  if (!isSanctioned) {
    return createPortal(
      <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl shadow-2xl border border-amber-300 dark:border-slate-800 overflow-hidden">
          <div className="bg-gradient-to-r from-[#FFFDF7] via-[#FEF3C7] to-[#FDE68A] dark:from-slate-950 dark:to-slate-900 px-5 py-4 border-b border-amber-300 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-800 dark:text-amber-400" />
              <strong className="text-sm font-extrabold text-slate-950 dark:text-white">
                Sanction PDF Locked Pending Approval
              </strong>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-400 hover:bg-amber-200/60 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-5 space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <p>
              Official <strong>Sanction Letter, {showRbi ? 'RBI Key Fact Statement (KFS)' : 'Key Fact Statement (KFS)'} &amp; Agreement PDFs</strong> for application <strong className="font-mono text-slate-900 dark:text-white">{application.id}</strong> are issued exclusively after final credit underwriting approval.
            </p>
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-200 font-semibold">
              Current Stage: {application.status.replace(/_/g, ' ').toUpperCase()} — You will receive an automatic email and My Loan unlock notification as soon as approved.
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[42px] py-2 bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-400 text-slate-950 font-black rounded-xl border border-amber-400"
            >
              Understood
            </button>
          </div>
        </div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div className="udaan-hd-print-portal fixed inset-0 z-50 overflow-y-auto bg-slate-950/75 backdrop-blur-xs flex items-start sm:items-center justify-center p-0 sm:p-4">
      <div className="udaan-hd-print-sheet bg-white dark:bg-slate-900 w-full max-w-4xl sm:rounded-2xl shadow-2xl border border-amber-300 dark:border-slate-800 overflow-hidden sm:my-6">
        {/* Top Control Bar (Hidden in print/PDF) */}
        <div className="no-print bg-gradient-to-r from-[#FFFDF7] via-[#FEF3C7] to-[#FDE68A] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 text-slate-900 dark:text-white px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-amber-300 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0" />
            <div className="min-w-0">
              <span className="text-xs sm:text-sm font-bold text-slate-950 dark:text-white block truncate">
                {isDisbursed
                  ? 'HD Official Sanction, Signed KFS & Disbursal Advice PDF'
                  : showRbi
                  ? 'HD Official Loan Sanction Letter & RBI KFS'
                  : 'HD Official Loan Sanction Letter & KFS'}
              </span>
              <span className="text-[11px] text-amber-800 dark:text-amber-300 font-mono block truncate">
                Loan ID: {loanAccountId} · Ref: {docRef} · QR: {qrToken}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadOfflineFile}
              className="min-h-[40px] px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 border border-amber-300 dark:border-slate-600 text-slate-900 dark:text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span className="hidden sm:inline">Download HD File</span>
              <span className="sm:hidden">Save File</span>
            </button>

            <button
              type="button"
              onClick={handlePrintPdf}
              className="min-h-[40px] px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1.5 transition-colors shadow-xs border border-amber-500"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Save / Print HD PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close document viewer"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center hover:bg-amber-200/60 dark:hover:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {downloadedToast && (
          <div className="no-print bg-emerald-600 text-white px-6 py-2 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              HD Document downloaded! Open the saved file in your browser and tap Print / Save as PDF anytime offline.
            </span>
          </div>
        )}

        {/* HD Preview Zoom & Authenticity Inspector Bar (Hidden in Print) */}
        <div className="no-print bg-slate-50 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 min-w-0">
            <ScanSearch className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <span className="font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
              HD Detail Inspector
            </span>
            <span className="hidden md:inline text-slate-500 dark:text-slate-400 truncate">
              · Zoom in to verify QR seal, DSA CIN, KFS APR &amp; e-Sign stamp before downloading
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <div className="inline-flex items-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoomLevel <= MIN_ZOOM}
                aria-label="Zoom out sanction letter"
                title="Zoom Out (-)"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none transition-colors"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span
                aria-live="polite"
                className="px-2.5 text-xs font-mono font-black text-slate-900 dark:text-amber-300 tabular-nums min-w-[54px] text-center select-none"
              >
                {Math.round(zoomLevel * 100)}%
              </span>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoomLevel >= MAX_ZOOM}
                aria-label="Zoom in sanction letter"
                title="Zoom In (+)"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none transition-colors"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Presets */}
            <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800">
              {ZOOM_PRESETS.map((preset) => {
                const active = Math.abs(zoomLevel - preset) < 0.03;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setZoomLevel(preset)}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold font-mono tabular-nums whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#07142B] dark:bg-amber-400 text-white dark:text-slate-950 shadow-2xs'
                        : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {Math.round(preset * 100)}%
                  </button>
                );
              })}
            </div>

            {zoomLevel !== 1 && (
              <button
                type="button"
                onClick={handleResetZoom}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 hover:bg-amber-200 dark:hover:bg-amber-900/60 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-300 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Scrollable & Pannable HD Document Inspection Viewport */}
        <div
          className={`udaan-zoom-viewport bg-slate-200/70 dark:bg-slate-950/90 overflow-auto max-h-[72vh] sm:max-h-[74vh] ${
            zoomLevel > 1 ? 'p-3 sm:p-6 cursor-grab active:cursor-grabbing' : 'p-0 sm:p-4'
          }`}
        >
          <div
            className={`udaan-zoom-sizer ${zoomLevel <= 1 ? 'mx-auto' : ''}`}
            style={
              zoomLevel !== 1 && docSize.width > 0 && docSize.height > 0
                ? {
                    width: `${Math.round(docSize.width * zoomLevel)}px`,
                    height: `${Math.round(docSize.height * zoomLevel)}px`,
                  }
                : undefined
            }
          >
            {/* ==================== PAGE 1 & PAGE 2: OFFICIAL HD LETTERHEAD ==================== */}
            <div
              ref={docCanvasRef}
              className={`udaan-zoom-canvas p-6 sm:p-10 space-y-6 text-slate-800 text-sm leading-normal bg-white sm:rounded-xl sm:shadow-sm ${
                zoomLevel > 1 ? 'ring-1 ring-amber-400/50 shadow-lg' : ''
              }`}
              style={
                zoomLevel !== 1 && docSize.width > 0
                  ? {
                      width: `${docSize.width}px`,
                      transform: `scale(${zoomLevel})`,
                      transformOrigin: 'top left',
                      transition: 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
                    }
                  : { transition: 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)' }
              }
            >
          {/* Letterhead Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-amber-500 pb-5">
            <div className="space-y-2">
              {!showPartners || assignedPartner === 'Unassigned' ? (
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-400 text-slate-950 font-black flex items-center justify-center text-base">
                    UF
                  </div>
                  <div>
                    <strong className="text-base font-black text-slate-900 block">
                      {cms.companyLegalName}
                    </strong>
                    <span className="text-[11px] text-slate-500">
                      {showRbi
                        ? 'RBI-Aligned Institutional Credit & Underwriting Desk'
                        : 'Authorized Institutional Credit & Underwriting Desk'}
                    </span>
                  </div>
                </div>
              ) : (
                <PartnerLogo partner={assignedPartner} size="lg" variant="full" />
              )}

              <div className="text-[11px] text-slate-600 space-y-0.5 pt-1">
                <p className="font-semibold text-slate-800">
                  Authorized Corporate DSA Channel: {cms.companyLegalName}
                </p>
                <p className="font-mono text-slate-500">
                  DSA Code: {cms.dsaCode} · CIN: {cms.cinNumber}
                </p>
              </div>
            </div>

            <div className="sm:text-right space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-black uppercase tracking-wider border bg-emerald-50 text-emerald-900 border-emerald-300">
                <Award className="w-3.5 h-3.5 text-emerald-700" />
                <span>
                  {isDisbursed ? 'Sanctioned & Disbursed' : 'Formal Sanction Approved'}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Loan Account ID: <strong className="font-mono text-amber-900">{loanAccountId}</strong>
              </p>
              <p className="text-xs text-slate-600">
                Issue Date:{' '}
                <strong className="font-mono text-slate-900">
                  {formatDateOnly(sanctionDetails?.sanctionDate || application.updatedAt)}
                </strong>
              </p>
              <p className="text-xs text-slate-600">
                Sanction Ref: <strong className="font-mono text-slate-900">{docRef}</strong>
              </p>
              {partnerRefNumber && (
                <p className="text-xs text-slate-600">
                  Bank LAN / File: <strong className="font-mono text-slate-900">{partnerRefNumber}</strong>
                </p>
              )}
            </div>
          </div>

          {/* Borrower KYC + QR Verification Seal */}
          <div className="udaan-avoid-break flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-br from-[#FFFDF7] via-[#FEF9E7] to-[#FEF3C7]/70 p-4 sm:p-5 rounded-xl border border-amber-300">
            <div className="space-y-1 text-xs text-slate-700">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 block">
                Verified Borrower KYC &amp; Address Record
              </span>
              <p className="font-extrabold text-slate-900 text-base">{customer.fullName}</p>
              <p>
                PAN: <strong className="font-mono text-slate-900">{customer.panNumber}</strong>
                <span className="mx-1.5 text-slate-300">·</span>
                Aadhaar: <strong className="font-mono text-slate-900">XXXX-XXXX-{customer.aadhaarLast4}</strong>
              </p>
              <p>
                Mobile: <strong className="font-mono text-slate-900">+91 {customer.mobile}</strong>
                <span className="mx-1.5 text-slate-300">·</span>
                Email: <span className="text-slate-900">{customer.email}</span>
              </p>
              <p className="text-slate-600">
                {customer.currentAddress}, {customer.city}, {customer.state} - {customer.pincode}
              </p>
            </div>

            {/* Scannable Level-H QR Verification Matrix with Udaan Logo */}
            <div className="flex sm:flex-col items-center gap-3 sm:gap-1.5 bg-white p-2.5 rounded-xl border border-amber-300 shrink-0 self-start sm:self-auto">
              <UdaanQrPassSvg
                value={sanctionVerifyUrl}
                size={84}
                ariaLabel="Digital Document Verification QR"
              />
              <div className="text-left sm:text-center">
                <span className="text-[9px] font-bold text-emerald-700 uppercase block">
                  {qrToken}
                </span>
                <span className="text-[10px] font-mono font-bold text-slate-800 block">
                  {checksum}
                </span>
              </div>
            </div>
          </div>

          {/* Disbursal Confirmation Banner (When Disbursed) */}
          {isDisbursed && sanctionDetails && (
            <div className="udaan-avoid-break p-4 bg-emerald-50 border-2 border-emerald-400 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5">
                <BadgeCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-emerald-950 text-sm block">
                    Disbursal Completed — Funds Credited to Primary Bank Account
                  </strong>
                  <span className="text-emerald-800">
                    NEFT / RTGS UTR:{' '}
                    <strong className="font-mono">{sanctionDetails.disbursementUtr || 'CONFIRMED'}</strong>
                    {' · '}Disbursed On:{' '}
                    <strong className="font-mono">
                      {sanctionDetails.disbursementDate
                        ? formatDateOnly(sanctionDetails.disbursementDate)
                        : formatDateOnly(application.updatedAt)}
                    </strong>
                  </span>
                </div>
              </div>
              <div className="sm:text-right shrink-0">
                <span className="text-[10px] uppercase font-bold text-emerald-700 block">
                  Net Transferred
                </span>
                <strong className="text-lg font-black font-mono text-emerald-900 tabular-nums">
                  {formatINR(sanctionDetails.disbursedAmount || kfs.netDisbursalAmount)}
                </strong>
              </div>
            </div>
          )}

          {/* Subject & Formal Salutation */}
          <div className="text-xs space-y-1.5">
            <p className="text-slate-900">
              <strong>Subject:</strong>{' '}
              {isSanctioned
                ? `Formal Sanction & Key Fact Statement for ${loanRequest.loanType} (${application.id})`
                : `Provisional Underwriting Dossier & Pre-Sanction Assessment for ${loanRequest.loanType} (${application.id})`}
            </p>
            <p className="text-slate-600 leading-relaxed">
              Dear <strong>{customer.fullName}</strong>, with reference to your loan request routed through{' '}
              <strong>{cms.companyLegalName}</strong> ({cms.dsaCode}) for{' '}
              <strong>{deskDisplayTag}</strong>, please review your verified credit terms below:
            </p>
          </div>

          {/* Primary Terms Summary Table */}
          <div className="udaan-avoid-break border border-amber-300 rounded-xl overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-gradient-to-r from-[#FFFBEB] via-[#FEF3C7] to-[#FDE68A] text-amber-950 font-extrabold border-b border-amber-300">
                <tr>
                  <th className="p-3">Sanction &amp; Facility Parameter</th>
                  <th className="p-3 text-right">Approved Loan Terms</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100">
                <tr>
                  <td className="p-3 font-medium text-slate-700">
                    {showPartners ? 'Lending Partner & Loan Account ID' : 'Underwriting Desk & Loan Account ID'}
                  </td>
                  <td className="p-3 text-right font-bold text-slate-900">
                    {deskDisplayName} · <span className="font-mono text-amber-900">{loanAccountId}</span>
                  </td>
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-700">Sanctioned Principal Amount</td>
                  <td className="p-3 text-right font-mono font-black text-emerald-700 text-sm tabular-nums">
                    {formatINR(kfs.principal)}
                  </td>
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-700">Annual Rate of Interest (ROI) &amp; APR</td>
                  <td className="p-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                    {kfs.roi.toFixed(2)}% p.a. (Reducing) · APR {kfs.aprPercent}%
                  </td>
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-700">Approved Tenor &amp; Monthly EMI</td>
                  <td className="p-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                    {kfs.tenureMonths} Months · {formatINR(kfs.monthlyEmi)} / mo
                  </td>
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-700">First Interest &amp; EMI Due Date</td>
                  <td className="p-3 text-right font-mono font-bold text-amber-900 tabular-nums">
                    {scheduleMeta.firstEmiDueDate} · {scheduleMeta.monthlyDueDayLabel}
                  </td>
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-700">Final Loan Maturity Date</td>
                  <td className="p-3 text-right font-mono font-semibold text-slate-800">
                    {scheduleMeta.maturityDate}
                  </td>
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-700">
                    {zeroFee
                      ? 'Processing Fee (Zero Processing Fee Offer)'
                      : `Processing Fee (${kfs.processingFeePct}%) + ${cms.kfsGstPct}% GST (Adjusted at Disbursal)`}
                  </td>
                  <td className="p-3 text-right font-mono font-medium text-slate-900 tabular-nums">
                    {zeroFee ? (
                      <strong className="text-emerald-700">₹0 (Zero Processing Fee)</strong>
                    ) : (
                      <>
                        {formatINR(kfs.processingFeeAmount)} + {formatINR(kfs.gstAmount)} ={' '}
                        <strong>{formatINR(kfs.totalUpfrontDeduction)}</strong>
                      </>
                    )}
                  </td>
                </tr>
                <tr className="bg-emerald-50/70">
                  <td className="p-3 font-bold text-emerald-950">
                    Net Disbursement Credit to Bank Account
                  </td>
                  <td className="p-3 text-right font-mono font-black text-emerald-800 text-sm tabular-nums">
                    {formatINR(sanctionDetails?.disbursedAmount || kfs.netDisbursalAmount)}
                  </td>
                </tr>
                {sanctionDetails?.validUntil && (
                  <tr>
                    <td className="p-3 font-medium text-slate-700">Sanction Letter Validity</td>
                    <td className="p-3 text-right font-medium text-slate-800">
                      Valid till {formatDateOnly(sanctionDetails.validUntil)} (30 Days)
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Statutory Zero-Advance Fee Guarantee Box */}
          <div className="udaan-avoid-break p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950">
            <strong className="block mb-0.5">
              {zeroFee
                ? `₹0 Zero Processing Fee & ₹0 Advance Fee Guarantee (${cms.companyLegalName})`
                : `₹0 Advance Fee Statutory Protection (${cms.companyLegalName})`}
            </strong>
            <span>
              {sanitizeCustomerCopy(cms.charterDescription, cms)} Helpline:{' '}
              <strong className="font-mono">{cms.helplinePhone}</strong>
            </span>
          </div>

          {/* Conditions */}
          <div className="udaan-avoid-break space-y-1.5 text-xs">
            <span className="font-bold text-slate-900 uppercase tracking-wider text-[11px] block">
              Disbursement Prerequisites &amp; Standard Covenants
            </span>
            <ul className="space-y-1 list-disc pl-5 text-slate-600">
              {(sanctionDetails?.conditions || [
                'Completion of digital KYC & bank statement verification against NSDL/NPCI records',
                'Execution of e-Sign Loan Agreement & NACH e-Mandate for automated monthly EMI',
                '₹1 Bank Penny-Drop validation confirming borrower ownership prior to NEFT credit',
              ]).map((cond, idx) => (
                <li key={idx}>{sanitizeCustomerCopy(cond, cms)}</li>
              ))}
            </ul>
          </div>

          {/* ==================== PAGE 2: KEY FACT STATEMENT & REPAYMENT SCHEDULE ==================== */}
          <div className="udaan-print-page-break pt-6 border-t-2 border-dashed border-slate-300 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  {showRbi
                    ? 'RBI Digital Lending Directions Compliance'
                    : 'Digital Lending Transparency Charter'}
                </span>
                <h3 className="text-base font-extrabold text-slate-900">
                  Key Fact Statement (KFS) &amp; Repayment Schedule Snapshot
                </h3>
              </div>
              <span className="text-xs font-mono text-slate-500">
                Ref: {application.id} · Cooling-Off Period: 3 Days
              </span>
            </div>

            {/* KFS 4-Stat Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-500 block text-[11px]">Sanctioned Principal</span>
                <strong className="font-mono font-bold text-slate-900 text-sm tabular-nums">
                  {formatINR(kfs.principal)}
                </strong>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-500 block text-[11px]">Total Interest Payable</span>
                <strong className="font-mono font-bold text-amber-800 text-sm tabular-nums">
                  {formatINR(kfs.totalInterestPayable)}
                </strong>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-slate-500 block text-[11px]">Total Amount Payable</span>
                <strong className="font-mono font-bold text-slate-900 text-sm tabular-nums">
                  {formatINR(kfs.totalRepaymentAmount)}
                </strong>
              </div>
              <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                <span className="text-emerald-800 block text-[11px]">Annual Percentage Rate (APR)</span>
                <strong className="font-mono font-black text-emerald-800 text-sm tabular-nums">
                  {kfs.aprPercent}% p.a.
                </strong>
              </div>
            </div>

            {/* Amortization Snapshot Table */}
            <div className="udaan-avoid-break border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-xs">
                <strong className="text-slate-800">EMI Amortization Preview (Reducing Balance)</strong>
                <span className="text-[11px] text-slate-500 font-mono">
                  {kfs.tenureMonths} Installments @ {kfs.roi.toFixed(2)}%
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="p-2.5">Month</th>
                      <th className="p-2.5 text-right">Opening Bal.</th>
                      <th className="p-2.5 text-right">EMI</th>
                      <th className="p-2.5 text-right">Principal</th>
                      <th className="p-2.5 text-right">Interest</th>
                      <th className="p-2.5 text-right">Closing Bal.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                    {kfs.scheduleSample.map((row, idx) => (
                      <React.Fragment key={row.month}>
                        {idx === 6 && kfs.tenureMonths > 7 && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={6} className="p-2 text-center font-sans text-[11px] text-slate-500">
                              ... Installments #7 through #{kfs.tenureMonths - 1} continue at{' '}
                              {formatINR(kfs.monthlyEmi)}/month ...
                            </td>
                          </tr>
                        )}
                        <tr>
                          <td className="p-2.5 font-bold text-slate-900">#{row.month}</td>
                          <td className="p-2.5 text-right text-slate-600">{formatINR(row.openingBalance)}</td>
                          <td className="p-2.5 text-right font-bold text-slate-900">{formatINR(row.emi)}</td>
                          <td className="p-2.5 text-right text-emerald-700">{formatINR(row.principalComponent)}</td>
                          <td className="p-2.5 text-right text-amber-700">{formatINR(row.interestComponent)}</td>
                          <td className="p-2.5 text-right text-slate-800">{formatINR(row.closingBalance)}</td>
                        </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Official Seal & Signatories Footer */}
          <div className="udaan-avoid-break pt-5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-6 text-xs">
            <div className="space-y-1 text-slate-500">
              <p className="font-bold text-slate-800">{cms.companyLegalName} (DSA: {cms.dsaCode})</p>
              <p>{cms.officeAddress}</p>
              <p>
                Helpline: <strong className="font-mono text-slate-700">{cms.helplinePhone}</strong> ·{' '}
                <span>{cms.supportEmail}</span>
              </p>
              <p className="text-[11px]">
                GRO: {cms.groName} ({cms.groEmail} · {cms.groSla})
              </p>
            </div>

            <div className="flex items-center gap-4 sm:text-right">
              {/* Vector Official Stamp */}
              <svg
                width="68"
                height="68"
                viewBox="0 0 80 80"
                className="shrink-0"
                aria-label="Official Credit Verification Seal"
              >
                <circle cx="40" cy="40" r="36" fill="none" stroke="#0f766e" strokeWidth="2.5" strokeDasharray="4 2" />
                <circle cx="40" cy="40" r="28" fill="none" stroke="#0f766e" strokeWidth="1.2" />
                <text x="40" y="34" textAnchor="middle" fill="#0f766e" fontSize="8" fontWeight="800">
                  UDAAN FIN
                </text>
                <text x="40" y="45" textAnchor="middle" fill="#0f766e" fontSize="7" fontWeight="700">
                  VERIFIED
                </text>
                <text x="40" y="55" textAnchor="middle" fill="#0f766e" fontSize="6.5" fontFamily="monospace">
                  {cms.dsaCode}
                </text>
              </svg>

              <div className="space-y-0.5">
                <p className="font-mono text-[10px] text-emerald-700 font-bold">
                  e-Signed · {checksum}
                </p>
                <p className="font-extrabold text-slate-900 text-sm">Authorized Credit Signatory</p>
                <p className="text-slate-500 text-[11px]">
                  {assignedPartner === 'Unassigned' ? cms.companyLegalName : `${assignedPartner} Asset Hub`}
                </p>
              </div>
            </div>
          </div>
            </div>
          </div>
        </div>

        {/* Bottom Action Bar (Hidden in Print) */}
        <div className="no-print bg-slate-50 dark:bg-slate-900 px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Digitally generated HD A4 PDF-ready dossier · Valid for bank &amp; borrower verification.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintPdf}
              className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold rounded-lg transition-colors"
            >
              Print / Save HD PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-amber-100 dark:bg-slate-800 text-amber-950 dark:text-white font-semibold rounded-lg hover:bg-amber-200 dark:hover:bg-slate-700 transition-colors border border-amber-300 dark:border-slate-700"
            >
              Close Document
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
