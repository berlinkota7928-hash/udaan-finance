import React, { useState, useMemo, useRef } from 'react';
import {
  DocumentItem,
  LoanApplication,
  RegisteredClient,
} from '../../types/loan';
import {
  updateApplication,
  updateRegisteredClient,
} from '../../utils/storage';
import { verifySelfieKycApi } from '../../utils/webhookClient';
import { formatDate, formatINR } from '../../utils/formatters';
import { prepareDocumentPreviewDataUrl } from '../../utils/imageCompress';
import { useLanguage } from '../../utils/i18n';
import { speakGuideText } from '../../utils/audioGuide';
import {
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  Clock,
  FileText,
  ChevronRight,
  ChevronLeft,
  Camera,
  ShieldCheck,
  ArrowRight,
  RefreshCw,
  Lock,
  Landmark,
  Languages,
  Volume2,
} from 'lucide-react';

interface KycDocumentWizardProps {
  client: RegisteredClient;
  clientApps: LoanApplication[];
  onClientUpdated: (updated: RegisteredClient) => void;
  onApplyFirstLoan?: () => void;
  onViewLoanStatus?: (appId: string) => void;
}

interface RequiredDocBlueprint {
  key: string;
  name: string;
  category: DocumentItem['category'];
  reason: string;
  complianceTip: string;
  matchKeywords: string[];
  askPanInput?: boolean;
  isSelfieStep?: boolean;
}

interface ResolvedKycStep extends RequiredDocBlueprint {
  existingDoc?: DocumentItem;
  status: DocumentItem['status'];
}

export function buildRequiredKycChecklist(
  client: RegisteredClient,
  app?: LoanApplication
): ResolvedKycStep[] {
  const empType = app?.financials.employmentType || client.employmentType;
  const loanType = app?.loanRequest.loanType || 'Personal Loan';
  const amount = app?.loanRequest.requestedAmount || client.preApprovedLimit || 300000;

  const blueprints: RequiredDocBlueprint[] = [
    {
      key: 'pan',
      name: 'PAN Card Copy',
      category: 'Identity Proof',
      reason: `Mandatory NSDL KYC for ${loanType} underwriting`,
      complianceTip: 'Clear front photo or e-PAN PDF with readable 10-digit PAN & DOB.',
      matchKeywords: ['pan'],
      askPanInput: true,
    },
    {
      key: 'aadhaar',
      name: 'Aadhaar Card (Front/Back)',
      category: 'Identity Proof',
      reason: 'Mandatory UIDAI address & identity verification',
      complianceTip: 'Upload both front & back side or password-free masked e-Aadhaar PDF.',
      matchKeywords: ['aadhaar', 'aadhar'],
    },
    {
      key: 'live_selfie',
      name: 'Live Selfie / Liveness Photo KYC',
      category: 'Identity Proof',
      reason: 'RBI Digital Lending face-match verification against PAN photo',
      complianceTip: 'Take a clear front-camera selfie in bright lighting with face centered.',
      matchKeywords: ['selfie', 'liveness', 'face photo'],
      isSelfieStep: true,
    },
  ];

  if (empType === 'Salaried') {
    blueprints.push(
      {
        key: 'salary_slips',
        name: 'Last 3 Months Salary Slips',
        category: 'Income Proof',
        reason: `Required to verify monthly net income (${formatINR(app?.financials.monthlyInHandIncome || client.monthlySalary)})`,
        complianceTip: 'Latest 3 consecutive salary slips or company PDF payslips.',
        matchKeywords: ['salary slip', 'payslip', 'income proof'],
      },
      {
        key: 'bank_stmt',
        name: '6 Months Bank Account Statement',
        category: 'Banking',
        reason: `Verify salary credits into ${app?.financials.salaryCreditBank || 'your primary bank'}`,
        complianceTip: 'Download original e-Statement PDF directly from NetBanking (unprotected).',
        matchKeywords: ['bank statement', 'account statement', 'bank_statement'],
      }
    );
  } else if (empType === 'Business Owner / MSME' || loanType === 'Business Loan' || loanType === 'MSME / Machinery Loan') {
    blueprints.push(
      {
        key: 'gst_itr',
        name: 'GST Certificate & Last 2 Years ITR',
        category: 'Business Proof',
        reason: `Required for ${loanType} business vintage & turnover assessment`,
        complianceTip: 'Include GST Registration / Udyam certificate + ITR acknowledgement PDF.',
        matchKeywords: ['gst', 'itr', 'udyam', 'business', 'income proof'],
      },
      {
        key: 'biz_bank',
        name: '12 Months Current / Savings Bank Statement',
        category: 'Banking',
        reason: 'Verify business cashflow & ABB for NBFC/Bank credit limit',
        complianceTip: 'Full 12-month NetBanking PDF showing monthly credit inflows.',
        matchKeywords: ['bank statement', 'account statement', 'current account'],
      }
    );
  } else {
    blueprints.push(
      {
        key: 'pro_itr',
        name: 'Last 2 Years ITR & Computation of Income',
        category: 'Income Proof',
        reason: 'Required for Self-Employed Professional eligibility verification',
        complianceTip: 'ITR-3 / ITR-4 acknowledgement along with Balance Sheet / P&L if available.',
        matchKeywords: ['itr', 'computation', 'income proof', 'salary slip'],
      },
      {
        key: 'pro_bank',
        name: '6 Months Primary Bank Statement',
        category: 'Banking',
        reason: 'Assess monthly professional fee credits & active EMI discipline',
        complianceTip: 'NetBanking PDF statement covering the last 6 completed months.',
        matchKeywords: ['bank statement', 'account statement'],
      }
    );
  }

  if (loanType === 'Loan Against Property (LAP)' || loanType === 'Home Loan') {
    blueprints.push({
      key: 'property_deed',
      name: 'Registered Property Sale Deed & Tax Receipt',
      category: 'Property',
      reason: `Mandatory collateral verification for ${loanType}`,
      complianceTip: 'Clear scan of registered sale deed / allotment letter & latest municipal tax receipt.',
      matchKeywords: ['property', 'sale deed', 'title', 'lap'],
    });
  } else if (loanType === 'Loan Against Mutual Funds') {
    blueprints.push({
      key: 'mf_cas',
      name: 'CAMS / KFintech Consolidated MF Statement (CAS)',
      category: 'Income Proof',
      reason: 'Verify pledged mutual fund portfolio units & ISIN valuation',
      complianceTip: 'Generate CAS PDF from CAMS/MFCentral showing active non-demat or demat units.',
      matchKeywords: ['cas', 'mutual fund', 'cams', 'kfintech', 'folio'],
    });
  } else if (loanType === 'Two Wheeler Loan') {
    blueprints.push({
      key: 'vehicle_quote',
      name: 'Authorized Dealer Proforma Invoice',
      category: 'Business Proof',
      reason: 'Required by TVS Credit / HDFC / Bajaj to lock on-road vehicle price',
      complianceTip: 'Dealer quotation mentioning ex-showroom price, RTO & insurance breakup.',
      matchKeywords: ['proforma', 'quotation', 'dealer', 'vehicle'],
    });
  }

  if (amount >= 1000000 && empType === 'Salaried') {
    blueprints.push({
      key: 'form16',
      name: 'Latest Form 16 / Company ID Card',
      category: 'Income Proof',
      reason: `High-ticket sanction check (${formatINR(amount)})`,
      complianceTip: 'Form 16 Part A/B PDF or official corporate employee ID scan.',
      matchKeywords: ['form 16', 'form16', 'employee id', 'company id'],
    });
  }

  const existingAppDocs = app?.documents || [];
  const existingClientDocs = client.kycDocuments || [];
  const combinedDocs = [...existingAppDocs, ...existingClientDocs];

  return blueprints.map((bp) => {
    const matched = combinedDocs.find((d) => {
      const hay = `${d.name} ${d.fileName} ${d.category}`.toLowerCase();
      return bp.matchKeywords.some((kw) => hay.includes(kw));
    });

    if (matched) {
      return {
        ...bp,
        existingDoc: matched,
        status: matched.status,
      };
    }

    if (bp.isSelfieStep && (client.kycSelfieDataUrl || client.kycSelfieCapturedAt)) {
      return {
        ...bp,
        existingDoc: {
          id: `client-selfie-${client.id}`,
          name: bp.name,
          category: 'Identity Proof',
          fileName: `Selfie_${client.id}.jpg`,
          fileSize: 'Compressed Photo',
          fileDataUrl: client.kycSelfieDataUrl,
          mimeType: 'image/jpeg',
          uploadedAt: client.kycSelfieCapturedAt || client.createdAt,
          status:
            client.selfieStatus === 'Verified'
              ? 'Verified'
              : client.selfieStatus === 'Re-upload Requested'
              ? 'Re-upload Requested'
              : 'Pending Review',
        },
        status:
          client.selfieStatus === 'Verified'
            ? 'Verified'
            : client.selfieStatus === 'Re-upload Requested'
            ? 'Re-upload Requested'
            : 'Pending Review',
      };
    }

    if (
      ['bank_stmt', 'biz_bank', 'pro_bank'].includes(bp.key) &&
      (client.bankStatementUploadedAt || client.bankStatementFileName)
    ) {
      const st =
        client.bankStatementStatus === 'Verified'
          ? 'Verified'
          : client.bankStatementStatus === 'Re-upload Requested'
          ? 'Re-upload Requested'
          : 'Pending Review';
      return {
        ...bp,
        existingDoc: {
          id: `client-bank-${client.id}`,
          name: bp.name,
          category: 'Banking',
          fileName: client.bankStatementFileName || 'Bank_Statement.pdf',
          fileSize: client.bankStatementFileSize || 'PDF / Image',
          fileDataUrl: client.bankStatementFileDataUrl,
          mimeType: client.bankStatementMimeType,
          uploadedAt: client.bankStatementUploadedAt || client.createdAt,
          status: st,
        },
        status: st,
      };
    }

    return {
      ...bp,
      status: 'Not Uploaded',
    };
  });
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0.5 MB';
  if (bytes < 1024 * 1024) return `${Math.max(12, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const KycDocumentWizard: React.FC<KycDocumentWizardProps> = ({
  client,
  clientApps,
  onClientUpdated,
  onApplyFirstLoan,
  onViewLoanStatus,
}) => {
  const { lang, setLang, t } = useLanguage();
  const [selectedAppId, setSelectedAppId] = useState<string>(clientApps[0]?.id || '');
  const activeApp = useMemo(
    () => clientApps.find((a) => a.id === selectedAppId) || clientApps[0],
    [clientApps, selectedAppId]
  );

  const steps = useMemo(
    () => buildRequiredKycChecklist(client, activeApp),
    [client, activeApp]
  );

  const firstPendingIndex = useMemo(() => {
    const reuploadIdx = steps.findIndex((s) => s.status === 'Re-upload Requested');
    if (reuploadIdx !== -1) return reuploadIdx;
    const missingIdx = steps.findIndex((s) => s.status === 'Not Uploaded');
    if (missingIdx !== -1) return missingIdx;
    return 0;
  }, [steps]);

  const [stepIdx, setStepIdx] = useState<number>(firstPendingIndex);
  const safeIdx = Math.min(stepIdx, Math.max(0, steps.length - 1));
  const currentStep = steps[safeIdx];

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [panInput, setPanInput] = useState<string>(client.panNumber || activeApp?.customer.panNumber || '');
  const [docNote, setDocNote] = useState<string>('');
  const [uploading, setUploading] = useState<boolean>(false);
  const [uploadSuccessMsg, setUploadSuccessMsg] = useState<string | null>(null);
  const [uploadErrorMsg, setUploadErrorMsg] = useState<string | null>(null);
  const [bankStepMode, setBankStepMode] = useState<'pdf' | 'aa'>('pdf');
  const [aaBankName, setAaBankName] = useState<string>(client.bankStatementBankName || 'HDFC Bank');
  const [aaLast4, setAaLast4] = useState<string>('');
  const [aaOtpSent, setAaOtpSent] = useState<boolean>(false);
  const [aaOtp, setAaOtp] = useState<string>('');
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const verifiedCount = steps.filter((s) => s.status === 'Verified').length;
  const submittedOrVerifiedCount = steps.filter(
    (s) => s.status === 'Verified' || s.status === 'Pending Review'
  ).length;
  const pendingUploadCount = steps.filter(
    (s) => s.status === 'Not Uploaded' || s.status === 'Re-upload Requested'
  ).length;
  const completionPct = steps.length > 0 ? Math.round((submittedOrVerifiedCount / steps.length) * 100) : 0;

  const processAndUploadFile = async (fileToUpload: File) => {
    setUploadErrorMsg(null);
    setUploadSuccessMsg(null);

    if (currentStep?.status === 'Verified') {
      setUploadErrorMsg(
        t(
          'This document is already Verified & Locked by Admin. Re-upload is disabled unless Admin enables it.',
          'यह दस्तावेज़ एडमिन द्वारा सत्यापित व लॉक है। एडमिन अनुमति के बिना दोबारा अपलोड नहीं किया जा सकता।'
        )
      );
      return;
    }
    if (currentStep.askPanInput && panInput.trim() && !/^[A-Z]{5}[0-9]{4}[A-Z]$/i.test(panInput.trim())) {
      setUploadErrorMsg(
        t(
          'Please enter a valid 10-character PAN (e.g. ABCDE1234F) before uploading PAN card.',
          'कृपया सही 10-अंकों का PAN नंबर डालें (जैसे ABCDE1234F)।'
        )
      );
      return;
    }

    setSelectedFile(fileToUpload);
    setUploading(true);
    try {
      const nowIso = new Date().toISOString();
      let selfieRefNote = '';
      if (currentStep.isSelfieStep) {
        try {
          const res = await verifySelfieKycApi({
            applicationId: activeApp?.id || client.id,
            applicantName: `${client.firstName} ${client.lastName}`,
            fileName: fileToUpload.name,
            captureMode: 'camera_file',
            byteLength: fileToUpload.size,
          });
          selfieRefNote = `Liveness Ref: ${res.selfieVerificationRef} · `;
        } catch {
          selfieRefNote = 'Selfie Photo KYC · ';
        }
      }

      const previewRes = await prepareDocumentPreviewDataUrl(fileToUpload);
      const newDocPayload: DocumentItem = {
        id: currentStep.existingDoc?.id || `doc-kyc-${Date.now()}`,
        name: currentStep.name,
        category: currentStep.category,
        fileName: fileToUpload.name.slice(0, 120),
        fileSize: formatBytes(fileToUpload.size),
        uploadedAt: nowIso,
        status: 'Pending Review',
        ...(previewRes.fileDataUrl ? { fileDataUrl: previewRes.fileDataUrl } : {}),
        ...(previewRes.mimeType ? { mimeType: previewRes.mimeType } : {}),
        reviewNote: docNote.trim()
          ? `${selfieRefNote}Borrower note: ${docNote.trim().slice(0, 120)}`
          : previewRes.skippedReason
          ? `${selfieRefNote}${previewRes.skippedReason}`
          : `${selfieRefNote}Uploaded via Profile KYC Document Wizard — queued for underwriter review.`,
      };

      if (activeApp) {
        const existingDocs = [...activeApp.documents];
        const matchIdx = currentStep.existingDoc
          ? existingDocs.findIndex(
              (d) =>
                d.id === currentStep.existingDoc?.id ||
                d.name.trim().toLowerCase() === currentStep.name.trim().toLowerCase()
            )
          : -1;

        if (matchIdx !== -1) {
          existingDocs[matchIdx] = newDocPayload;
        } else if (existingDocs.length < 40) {
          existingDocs.push(newDocPayload);
        }

        const nextTimeline = [
          {
            id: `tl-doc-${Date.now()}`,
            timestamp: nowIso,
            title: `Borrower Uploaded ${currentStep.name}`,
            description: `File "${newDocPayload.fileName}" (${newDocPayload.fileSize}) attached for ${activeApp.loanRequest.loanType} review.`,
            actor: `${client.firstName} ${client.lastName}`,
            stage: activeApp.status,
            isClientVisible: true,
          },
          ...activeApp.timeline,
        ].slice(0, 95);

        const updatedCustomer =
          currentStep.askPanInput && panInput.trim().length === 10 && client.kycStatus !== 'Verified'
            ? { ...activeApp.customer, panNumber: panInput.trim().toUpperCase() }
            : activeApp.customer;

        updateApplication(activeApp.id, {
          customer: updatedCustomer,
          documents: existingDocs,
          timeline: nextTimeline,
        });
      }

      // Always mirror document onto RegisteredClient so pre-loan uploads appear in Admin Desk immediately
      const existingClientKyc = [...(client.kycDocuments || [])];
      const clientMatchIdx = existingClientKyc.findIndex(
        (d) =>
          d.id === newDocPayload.id ||
          d.name.trim().toLowerCase() === currentStep.name.trim().toLowerCase()
      );
      if (clientMatchIdx !== -1) {
        existingClientKyc[clientMatchIdx] = newDocPayload;
      } else if (existingClientKyc.length < 20) {
        existingClientKyc.push(newDocPayload);
      }

      const clientPatch: Partial<RegisteredClient> = {
        kycDocuments: existingClientKyc,
      };
      if (currentStep.askPanInput && panInput.trim().length === 10 && client.kycStatus !== 'Verified') {
        clientPatch.panNumber = panInput.trim().toUpperCase();
      }
      if (currentStep.isSelfieStep && previewRes.fileDataUrl && client.selfieStatus !== 'Verified') {
        clientPatch.kycSelfieDataUrl = previewRes.fileDataUrl;
        clientPatch.kycSelfieCapturedAt = nowIso;
        clientPatch.selfieStatus = 'Pending Review';
      }
      if (
        ['bank_stmt', 'biz_bank', 'pro_bank'].includes(currentStep.key) &&
        client.bankStatementStatus !== 'Verified'
      ) {
        clientPatch.bankStatementFileName = newDocPayload.fileName;
        clientPatch.bankStatementFileSize = newDocPayload.fileSize;
        if (previewRes.fileDataUrl) {
          clientPatch.bankStatementFileDataUrl = previewRes.fileDataUrl;
        }
        if (previewRes.mimeType) {
          clientPatch.bankStatementMimeType = previewRes.mimeType;
        }
        clientPatch.bankStatementUploadedAt = nowIso;
        clientPatch.bankStatementStatus = 'Pending Review';
      }

      const updatedClient = updateRegisteredClient(client.id, clientPatch);
      if (updatedClient) onClientUpdated(updatedClient);

      setUploadSuccessMsg(
        previewRes.skippedReason
          ? t(
              `"${currentStep.name}" uploaded ✓ (${previewRes.skippedReason})`,
              `"${currentStep.name}" अपलोड हो गया ✓ (${previewRes.skippedReason})`
            )
          : activeApp
          ? t(
              `"${currentStep.name}" uploaded & synced to ${activeApp.id} and Admin Desk!`,
              `"${currentStep.name}" सफलतापूर्वक अपलोड हो गया और Admin डेस्क पर भेज दिया गया है!`
            )
          : t(
              `"${currentStep.name}" saved & synced to Admin Desk! It will auto-attach when you apply for a loan.`,
              `"${currentStep.name}" सेव हो गया! लोन अप्लाई करने पर यह अपने-आप फाइल में जुड़ जाएगा।`
            )
      );
      setSelectedFile(null);
      setDocNote('');
      if (galleryInputRef.current) galleryInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';

      // Advance smoothly to next pending document if one exists
      const nextPending = steps.findIndex(
        (s, idx) =>
          idx !== safeIdx &&
          (s.status === 'Not Uploaded' || s.status === 'Re-upload Requested')
      );
      if (nextPending !== -1) {
        window.setTimeout(() => {
          setStepIdx(nextPending);
        }, 700);
      }
    } catch (err) {
      setUploadErrorMsg(
        err instanceof Error
          ? `${err.message} — कृपया Gallery से छोटा photo या screenshot चुनें।`
          : 'Document upload failed on device memory. कृपया Gallery से photo चुनें।'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadErrorMsg(null);
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) {
      setUploadErrorMsg(
        t(
          'File exceeds 20 MB limit. Please choose a smaller photo or compressed PDF.',
          'फाइल 20 MB से बड़ी है। कृपया छोटी फोटो या PDF चुनें।'
        )
      );
      return;
    }
    void processAndUploadFile(f);
  };

  const handleSubmitStepUpload = async () => {
    if (!selectedFile) {
      setUploadErrorMsg(
        t(
          'Tap "Gallery / PDF" or "Camera" above — choosing a file uploads it automatically.',
          'ऊपर "Gallery / PDF" या "Camera" दबाएं — फाइल चुनते ही अपने-आप अपलोड हो जाएगी।'
        )
      );
      return;
    }
    await processAndUploadFile(selectedFile);
  };

  const handleWizardAaInstantFetch = () => {
    setUploadErrorMsg(null);
    setUploadSuccessMsg(null);
    if (!currentStep || currentStep.status === 'Verified') return;
    const cleanOtp = aaOtp.replace(/\D/g, '');
    if (cleanOtp.length < 4) {
      setUploadErrorMsg('Enter the 4–6 digit AA Consent OTP (e.g. 123456).');
      return;
    }
    const cleanLast4 = aaLast4.replace(/\D/g, '').slice(-4) || '0000';
    const bankSlug = aaBankName.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'Bank';
    const fileName = `AA-Consent-Statement-${bankSlug}-${cleanLast4}.pdf`.slice(0, 120);
    const nowIso = new Date().toISOString();

    setUploading(true);
    window.setTimeout(() => {
      const updatedClient = updateRegisteredClient(client.id, {
        bankStatementFileName: fileName,
        bankStatementFileSize: 'AA Verified JSON',
        bankStatementBankName: aaBankName,
        bankStatementPeriod: 'Last 6 Months (AA Instant Fetch)',
        bankStatementUploadedAt: nowIso,
        bankStatementStatus: 'Pending Review',
      });
      if (updatedClient) onClientUpdated(updatedClient);

      if (activeApp) {
        const newDocPayload: DocumentItem = {
          id: currentStep.existingDoc?.id || `doc-bank-aa-${Date.now()}`,
          name: currentStep.name,
          category: 'Banking',
          fileName,
          fileSize: 'AA Verified JSON',
          uploadedAt: nowIso,
          status: 'Pending Review',
          reviewNote: `Fetched via RBI Account Aggregator OTP Consent (${aaBankName} **${cleanLast4})`,
        };
        const existingDocs = [...activeApp.documents];
        const matchIdx = currentStep.existingDoc
          ? existingDocs.findIndex((d) => d.id === currentStep.existingDoc?.id)
          : -1;
        if (matchIdx !== -1) {
          existingDocs[matchIdx] = newDocPayload;
        } else if (existingDocs.length < 40) {
          existingDocs.push(newDocPayload);
        }
        updateApplication(activeApp.id, {
          documents: existingDocs,
          timeline: [
            {
              id: `tl-aa-${Date.now()}`,
              timestamp: nowIso,
              title: `Borrower Fetched Bank Statement via AA Consent`,
              description: `${aaBankName} (**${cleanLast4}) 6-month statement fetched via Sahamati AA OTP and synced to dossier.`,
              actor: `${client.firstName} ${client.lastName}`,
              stage: activeApp.status,
              isClientVisible: true,
            },
            ...activeApp.timeline,
          ].slice(0, 95),
        });
      }

      setUploading(false);
      setAaOtpSent(false);
      setAaOtp('');
      setUploadSuccessMsg(
        t(
          `${aaBankName} 6-month statement fetched via AA Consent & synced to Admin Desk!`,
          `${aaBankName} बैंक स्टेटमेंट AA OTP से तुरंत प्राप्त हो गया!`
        )
      );
    }, 500);
  };

  return (
    <div id="profile-kyc-wizard" className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
      {/* Header + Progress Bar */}
      <div className="p-5 sm:p-6 bg-gradient-to-br from-[#FFFDF7] via-[#FFF6DC] to-[#FDE68A] dark:from-slate-900 dark:to-slate-950 text-slate-950 dark:text-white border-b border-amber-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-400">
                {t('Step-by-Step KYC Upload Wizard', 'आसान KYC डॉक्यूमेंट अपलोड')}
              </span>
              <button
                type="button"
                onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
                className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-slate-800 border border-amber-300 dark:border-amber-600/50 text-[11px] font-extrabold text-amber-950 dark:text-amber-300 inline-flex items-center gap-1"
              >
                <Languages className="w-3 h-3" />
                <span>{lang === 'en' ? 'हिंदी में देखें' : 'English'}</span>
              </button>
              {currentStep && (
                <button
                  type="button"
                  onClick={() => {
                    const msg =
                      lang === 'hi'
                        ? `स्टेप ${safeIdx + 1}: यहाँ अपनी ${currentStep.name} की साफ़ फोटो या पीडीएफ गैलरी से चुनें। चुनते ही अपलोड अपने आप पूरा हो जाएगा।`
                        : `Step ${safeIdx + 1}: Please select a clear photo or PDF of your ${currentStep.name} from Gallery. It will upload automatically.`;
                    speakGuideText(msg, lang);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 text-[11px] font-extrabold inline-flex items-center gap-1"
                >
                  <Volume2 className="w-3 h-3" />
                  <span>{t('Listen Guide (सुनें)', 'आवाज़ से सुनें')}</span>
                </button>
              )}
            </div>
            <h3 className="text-lg sm:text-xl font-black tracking-tight text-slate-950 dark:text-white">
              {pendingUploadCount > 0
                ? t(
                    `${pendingUploadCount} KYC Document${pendingUploadCount > 1 ? 's' : ''} Pending for Loan Verification`,
                    `लोन के लिए ${pendingUploadCount} KYC दस्तावेज़ बाकी हैं`
                  )
                : t(
                    'All Required Loan KYC Documents Uploaded',
                    'सभी ज़रूरी KYC दस्तावेज़ अपलोड हो चुके हैं'
                  )}
            </h3>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              {activeApp
                ? `Tailored for ${activeApp.id} · ${activeApp.loanRequest.loanType} (${client.employmentType})`
                : `Baseline checklist for ${client.employmentType} profile`}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0 bg-white/85 dark:bg-slate-900 border border-amber-300 dark:border-slate-800 rounded-2xl px-4 py-2.5 shadow-2xs">
            <div className="text-right">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Dossier Readiness</span>
              <strong className="font-mono text-lg font-black text-amber-900 dark:text-amber-400 tabular-nums">
                {completionPct}%
              </strong>
            </div>
            <div className="h-8 w-px bg-amber-200 dark:bg-slate-800" />
            <div className="text-left text-[11px]">
              <span className="text-emerald-700 dark:text-emerald-400 font-bold block tabular-nums">
                {verifiedCount} Verified
              </span>
              <span className="text-slate-700 dark:text-slate-300 block tabular-nums">
                {pendingUploadCount} Pending Upload
              </span>
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-2 rounded-full bg-amber-100 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              completionPct === 100 ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
            style={{ width: `${Math.max(6, completionPct)}%` }}
          />
        </div>

        {/* Application Picker if user has multiple loan applications */}
        {clientApps.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-400 shrink-0">Loan File:</span>
            {clientApps.map((app) => (
              <button
                key={app.id}
                type="button"
                onClick={() => {
                  setSelectedAppId(app.id);
                  setSelectedFile(null);
                  setUploadSuccessMsg(null);
                  setUploadErrorMsg(null);
                }}
                className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition-colors ${
                  activeApp?.id === app.id
                    ? 'bg-amber-400 text-slate-950 border-amber-500 shadow-2xs'
                    : 'bg-white/80 dark:bg-slate-900 text-slate-800 dark:text-slate-300 border-amber-200 dark:border-slate-700 hover:border-amber-400'
                }`}
              >
                {app.id} · {app.loanRequest.loanType}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* No Loan File Friendly Strip (Uploads still work immediately!) */}
      {!activeApp && (
        <div className="mx-5 mt-5 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div>
            <strong className="text-slate-900 dark:text-white block font-extrabold">
              {t(
                'Upload KYC Docs Now — Auto-Links When You Apply',
                'अभी KYC डॉक्यूमेंट अपलोड करें — लोन अप्लाई करते समय अपने-आप जुड़ जाएंगे'
              )}
            </strong>
            <span className="text-slate-600 dark:text-slate-300">
              {t(
                'You can upload PAN, Aadhaar, Selfie & Bank Statement right now without waiting, and start your loan application anytime.',
                'आप बिना इंतज़ार किए अभी PAN, आधार, सेल्फी व बैंक स्टेटमेंट अपलोड कर सकते हैं, और बाद में लोन अप्लाई कर सकते हैं।'
              )}
            </span>
          </div>
          {onApplyFirstLoan && (
            <button
              type="button"
              onClick={onApplyFirstLoan}
              className="min-h-[42px] px-4 py-2 bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 border border-amber-500/60 text-slate-950 font-black rounded-xl shrink-0 whitespace-nowrap"
            >
              {t('Apply for Loan →', 'लोन अप्लाई करें →')}
            </button>
          )}
        </div>
      )}

      {/* Horizontal Step Tabs (Scrollable on Mobile) */}
      <div className="px-5 pt-5 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 overflow-x-auto">
        {steps.map((step, idx) => {
          const isActive = idx === safeIdx;
          const isVerified = step.status === 'Verified';
          const isPendingReview = step.status === 'Pending Review';
          const isReupload = step.status === 'Re-upload Requested';

          return (
            <button
              key={step.key}
              type="button"
              onClick={() => {
                setStepIdx(idx);
                setSelectedFile(null);
                setUploadErrorMsg(null);
                setUploadSuccessMsg(null);
              }}
              className={`min-h-[44px] px-3.5 py-2 rounded-2xl border text-left flex items-center gap-2 shrink-0 transition-colors ${
                isActive
                  ? 'bg-gradient-to-r from-[#FFF8E1] to-[#FDE68A] dark:bg-amber-400 text-slate-950 border-amber-400 dark:border-amber-300 shadow-2xs'
                  : isReupload
                  ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200 border-rose-200 dark:border-rose-800 hover:border-rose-400'
                  : isVerified
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                  : isPendingReview
                  ? 'bg-amber-50/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/60'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full text-[11px] font-black flex items-center justify-center shrink-0 ${
                  isActive
                    ? 'bg-amber-500 dark:bg-slate-950 text-slate-950 dark:text-amber-400'
                    : isVerified
                    ? 'bg-emerald-600 text-white'
                    : isReupload
                    ? 'bg-rose-600 text-white'
                    : isPendingReview
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {isVerified ? '✓' : idx + 1}
              </span>
              <div className="min-w-0">
                <span className="text-xs font-bold block whitespace-nowrap">
                  {step.name.split('(')[0].trim()}
                </span>
                <span
                  className={`text-[10px] font-semibold block whitespace-nowrap ${
                    isActive
                      ? 'text-amber-950 dark:text-slate-800'
                      : isReupload
                      ? 'text-rose-700 dark:text-rose-400'
                      : isVerified
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : isPendingReview
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {step.status === 'Not Uploaded' ? 'Pending Upload' : step.status}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Step Wizard Workspace */}
      {currentStep && (
        <div className="p-5 sm:p-6 space-y-5 text-xs">
          {/* Step Status Banner */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                <span>
                  Step {safeIdx + 1} of {steps.length}
                </span>
                <span aria-hidden="true">·</span>
                <span>{currentStep.category}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    currentStep.status === 'Verified'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : currentStep.status === 'Re-upload Requested'
                      ? 'text-rose-700 dark:text-rose-400'
                      : currentStep.status === 'Pending Review'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-slate-700 dark:text-slate-300'
                  }
                >
                  {currentStep.status === 'Not Uploaded' ? 'Upload Pending' : currentStep.status}
                </span>
              </div>
              <h4 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                {currentStep.name}
              </h4>
              <p className="text-slate-600 dark:text-slate-300">{currentStep.reason}</p>
              <p className="text-[11px] font-bold text-amber-900 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/40 px-2.5 py-1.5 rounded-lg border border-amber-200/80 dark:border-amber-800/50 inline-block">
                💡 {t(
                  `Hindi Madad: Yahan apni "${currentStep.name.split('(')[0].trim()}" ki saaf photo Gallery se chunein — file select karte hi turant upload ho jayegi.`,
                  `आसान मदद: यहाँ अपनी "${currentStep.name.split('(')[0].trim()}" की साफ़ फोटो गैलरी से चुनें — चुनते ही अपने-आप अपलोड हो जाएगी।`
                )}
              </p>
            </div>

            {currentStep.status === 'Verified' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-bold shrink-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Verified by Underwriter</span>
              </span>
            )}
            {currentStep.status === 'Pending Review' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300 font-bold shrink-0">
                <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>Uploaded · Pending Desk Review</span>
              </span>
            )}
            {currentStep.status === 'Re-upload Requested' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 font-bold shrink-0">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <span>Re-upload Requested</span>
              </span>
            )}
          </div>

          {/* Existing Uploaded File Metadata or Reviewer Remark */}
          {currentStep.existingDoc && (
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2.5 min-w-0">
                <FileText className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <strong className="text-slate-900 dark:text-white block truncate font-mono">
                    {currentStep.existingDoc.fileName}
                  </strong>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    {currentStep.existingDoc.fileSize || 'PDF/Image'} · Uploaded{' '}
                    {formatDate(currentStep.existingDoc.uploadedAt)}
                  </span>
                  {currentStep.existingDoc.reviewNote && (
                    <span className="text-[11px] text-slate-700 dark:text-slate-300 font-medium block mt-1">
                      Desk Note: &quot;{currentStep.existingDoc.reviewNote}&quot;
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {currentStep.status === 'Verified' ? (
            <div className="p-4 sm:p-5 rounded-2xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <strong className="text-sm font-extrabold text-emerald-950 dark:text-emerald-200 block">
                  {t(
                    `Verified & Locked by Admin · Re-upload Disabled`,
                    `एडमिन द्वारा सत्यापित व लॉक · बदलाव बंद है`
                  )}
                </strong>
                <p className="text-[11px] text-emerald-800 dark:text-emerald-300/90 leading-relaxed">
                  {t(
                    'This document has been marked Verified by Udaan Finance Underwriting Desk. Editing or re-uploading is locked unless Admin enables Re-upload from the Control Desk.',
                    'यह दस्तावेज़ एडमिन द्वारा सत्यापित किया जा चुका है। जब तक एडमिन दोबारा अपलोड का विकल्प चालू नहीं करते, आप इसे बदल नहीं सकते।'
                  )}
                </p>
                {currentStep.askPanInput && panInput && (
                  <span className="inline-block mt-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 font-mono font-bold text-emerald-900 dark:text-emerald-300">
                    Locked PAN: {panInput}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Optional PAN Input when on PAN Step */}
              {currentStep.askPanInput && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Confirm 10-Digit PAN Number
                    </label>
                    <input
                      type="text"
                      maxLength={10}
                      disabled={client.kycStatus === 'Verified'}
                      value={panInput}
                      onChange={(e) => setPanInput(e.target.value.toUpperCase())}
                      placeholder="ABCDE1234F"
                      className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold uppercase text-base sm:text-sm text-slate-900 dark:text-white disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Optional Note / PDF Password (if any)
                    </label>
                    <input
                      type="text"
                      value={docNote}
                      onChange={(e) => setDocNote(e.target.value)}
                      placeholder="e.g. Unprotected e-PAN PDF"
                      className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              )}

              {!currentStep.askPanInput && (
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Optional Note / Password Hint for Credit Officer
                  </label>
                  <input
                    type="text"
                    value={docNote}
                    onChange={(e) => setDocNote(e.target.value)}
                    placeholder="e.g. NetBanking statement covers May–Oct 2026"
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                  />
                </div>
              )}

              {/* Banking Steps: Toggle PDF Upload vs Instant Bank Fetch (AA OTP) */}
              {['bank_stmt', 'biz_bank', 'pro_bank'].includes(currentStep.key) && (
                <div className="space-y-3">
                  <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-1 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setBankStepMode('pdf');
                        setUploadErrorMsg(null);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                        bankStepMode === 'pdf'
                          ? 'bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700'
                      }`}
                    >
                      Upload Statement PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBankStepMode('aa');
                        setUploadErrorMsg(null);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                        bankStepMode === 'aa'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700'
                      }`}
                    >
                      <Landmark className="w-3 h-3" />
                      <span>Instant Bank Fetch (AA OTP)</span>
                    </button>
                  </div>

                  {bankStepMode === 'aa' && (
                    <div className="p-4 rounded-2xl border border-indigo-300 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 space-y-3">
                      <div className="flex items-start gap-2.5">
                        <Landmark className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                        <div>
                          <strong className="text-sm font-extrabold text-slate-900 dark:text-white block">
                            RBI Account Aggregator (AA) Instant Fetch
                          </strong>
                          <span className="text-[11px] text-slate-600 dark:text-slate-300">
                            Verify once via bank-linked OTP — no manual PDF upload required.
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                        <div>
                          <label className="text-[10px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                            Select Bank
                          </label>
                          <select
                            value={aaBankName}
                            onChange={(e) => setAaBankName(e.target.value)}
                            className="w-full min-h-[40px] px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold text-xs"
                          >
                            {['HDFC Bank', 'ICICI Bank', 'State Bank of India (SBI)', 'Axis Bank', 'Kotak Mahindra Bank', 'IndusInd Bank', 'Bank of Baroda', 'Punjab National Bank'].map((b) => (
                              <option key={b} value={b}>{b}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                            Last 4 A/C Digits
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            value={aaLast4}
                            onChange={(e) => setAaLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                            placeholder="e.g. 4821"
                            className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-xs"
                          />
                        </div>
                        {!aaOtpSent ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (aaLast4.replace(/\D/g, '').length !== 4) {
                                setUploadErrorMsg('Enter last 4 digits of your bank account first.');
                                return;
                              }
                              setUploadErrorMsg(null);
                              setAaOtpSent(true);
                              setUploadSuccessMsg(
                                `AA Consent OTP dispatched for ${aaBankName} (**${aaLast4}). Demo OTP: 123456`
                              );
                            }}
                            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs"
                          >
                            Send AA Consent OTP
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              value={aaOtp}
                              onChange={(e) => setAaOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                              placeholder="OTP (123456)"
                              className="w-28 min-h-[40px] px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 text-slate-900 dark:text-white font-mono font-bold text-xs"
                            />
                            <button
                              type="button"
                              disabled={uploading}
                              onClick={handleWizardAaInstantFetch}
                              className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs"
                            >
                              {uploading ? 'Fetching...' : 'Fetch & Sync'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 1-Step Instant Upload Dropzone (Auto-Uploads Immediately On Pick!) */}
              {(!['bank_stmt', 'biz_bank', 'pro_bank'].includes(currentStep.key) || bankStepMode === 'pdf') && (
                <div className="p-4 sm:p-5 rounded-2xl border-2 border-dashed border-amber-300 dark:border-amber-700/70 bg-amber-50/40 dark:bg-amber-950/20 space-y-3">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                        {uploading ? (
                          <RefreshCw className="w-5 h-5 animate-spin" />
                        ) : (
                          <UploadCloud className="w-5 h-5" />
                        )}
                      </div>
                      <div>
                        <strong className="text-sm font-extrabold text-slate-900 dark:text-white block">
                          {uploading
                            ? t('Compressing & Uploading... Please Wait', 'अपलोड हो रहा है... कृपया 2 सेकंड रुकें')
                            : currentStep.status === 'Pending Review'
                            ? `Replace / Update ${currentStep.name}`
                            : currentStep.status === 'Re-upload Requested'
                            ? `Re-upload ${currentStep.name} (Enabled by Admin)`
                            : `1-Tap Upload: ${currentStep.name}`}
                        </strong>
                        <span className="text-[11px] text-slate-600 dark:text-slate-300 block">
                          {currentStep.complianceTip} ·{' '}
                          <strong className="text-amber-900 dark:text-amber-300">
                            {t(
                              'Auto-uploads right when you select the file.',
                              'फाइल चुनते ही अपने-आप अपलोड और सेव हो जाएगी।'
                            )}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <label className={`relative overflow-hidden min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 border border-amber-500/60 text-slate-950 font-black flex items-center justify-center gap-1.5 shrink-0 ${uploading ? 'opacity-60 pointer-events-none' : 'cursor-pointer'}`}>
                        <UploadCloud className="w-4 h-4" />
                        <span>
                          {uploading
                            ? t('Uploading...', 'अपलोड जारी...')
                            : currentStep.isSelfieStep
                            ? t('Gallery Photo', 'गैलरी से फोटो')
                            : t('Gallery / PDF', 'फोटो / PDF चुनें')}
                        </span>
                        <input
                          ref={galleryInputRef}
                          type="file"
                          disabled={uploading}
                          accept={
                            currentStep.isSelfieStep
                              ? 'image/*'
                              : 'image/*,application/pdf,.pdf,.jpg,.jpeg,.png,.webp'
                          }
                          onChange={handleSelectFile}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                        />
                      </label>

                      <label className={`relative overflow-hidden min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:border-amber-500 text-slate-900 dark:text-white font-bold flex items-center justify-center gap-1.5 shrink-0 ${uploading ? 'opacity-60 pointer-events-none' : 'cursor-pointer'}`}>
                        <Camera className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        <span>{t('Camera', 'कैमरा')}</span>
                        <input
                          ref={cameraInputRef}
                          type="file"
                          disabled={uploading}
                          accept="image/*"
                          capture={currentStep.isSelfieStep ? 'user' : 'environment'}
                          onChange={handleSelectFile}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                        />
                      </label>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t(
                      'Low phone memory tip: Prefer choosing a saved Gallery photo or Screenshot instead of taking a heavy high-MP photo directly.',
                      'टिप: अगर मोबाइल में "Low memory" दिखे, तो पहले से खींची Photo (Gallery) या Screenshot अपलोड करें।'
                    )}
                  </p>

                  {selectedFile && uploading && (
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <strong className="text-slate-900 dark:text-white font-mono block truncate">
                          {selectedFile.name}
                        </strong>
                        <span className="text-[11px] text-amber-700 dark:text-amber-400 font-semibold">
                          Optimizing &amp; uploading ({formatBytes(selectedFile.size)})...
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => void handleSubmitStepUpload()}
                        className="min-h-[40px] px-3 py-1.5 bg-amber-400 text-slate-950 font-black rounded-xl flex items-center gap-1.5 shrink-0"
                      >
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Uploading...</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {uploadErrorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 font-bold">
              {uploadErrorMsg}
            </div>
          )}

          {uploadSuccessMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-bold flex items-center justify-between gap-2">
              <span>{uploadSuccessMsg}</span>
              {activeApp && onViewLoanStatus && (
                <button
                  type="button"
                  onClick={() => onViewLoanStatus(activeApp.id)}
                  className="text-emerald-950 dark:text-emerald-200 underline font-extrabold shrink-0"
                >
                  Track File →
                </button>
              )}
            </div>
          )}

          {/* Step Footer Navigation */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={safeIdx === 0}
              onClick={() => {
                setStepIdx((i) => Math.max(0, i - 1));
                setSelectedFile(null);
                setUploadErrorMsg(null);
                setUploadSuccessMsg(null);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-800 dark:text-slate-200 font-bold flex items-center gap-1.5"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>

            <div className="flex items-center gap-2">
              {activeApp && pendingUploadCount === 0 && onViewLoanStatus && (
                <button
                  type="button"
                  onClick={() => onViewLoanStatus(activeApp.id)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center gap-1.5 whitespace-nowrap"
                >
                  <span>View Application Status</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                disabled={safeIdx >= steps.length - 1}
                onClick={() => {
                  setStepIdx((i) => Math.min(steps.length - 1, i + 1));
                  setSelectedFile(null);
                  setUploadErrorMsg(null);
                  setUploadSuccessMsg(null);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-black flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Next Document</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
