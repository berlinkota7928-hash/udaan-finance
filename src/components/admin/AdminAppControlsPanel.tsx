import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  AppAdminConfig,
  LoanProductConfig,
  LendingPartnerName,
  AdminBulkCampaignRecord,
  ClientNotification,
} from '../../types/loan';
import {
  getAppConfig,
  saveAppConfig,
  getWebsiteConfig,
  setShowLendingPartnersMaster,
  setHideAllRbiAndPartnersMaster,
  updateLoanProductConfig,
  getRegisteredClients,
  getApplications,
  updateApplication,
  addClientNotification,
  buildNotificationForApplication,
  formatFormalEmailText,
  buildPremiumBankingEmailHtml,
} from '../../utils/storage';
import { emitFinTechWebhookEvent, sendTransactionalEmailApi } from '../../utils/webhookClient';
import { buildQrMatrixCells } from '../../utils/hdDocumentGenerator';
import { formatINR, formatDate } from '../../utils/formatters';
import {
  Check,
  CheckCircle2,
  Megaphone,
  Gift,
  Sliders,
  Eye,
  EyeOff,
  Save,
  ShieldAlert,
  Smartphone,
  ToggleRight,
  QrCode,
  CreditCard,
  Upload,
  RotateCcw,
  Fingerprint,
  ScanFace,
  MapPin,
  Send,
  Bell,
  Unlock,
  X,
  Sparkles,
  UserCheck,
  Palette,
  MessageCircle,
  PhoneCall,
} from 'lucide-react';
import {
  CLIENT_HEADER_PRESETS,
  normalizeHexColor,
  resolveClientHeaderTheme,
} from '../../utils/headerTheme';
import {
  CREDIT_CARD_VISUAL_THEMES,
  resolveCreditCardVisualTheme,
} from '../../utils/creditCardTheme';
import { UdaanBlueLogo } from '../common/UdaanBlueLogo';
import { verifyAllDisbursalStepsForApplication } from '../../utils/adminVerifyAll';
import { CheckCheck, ShieldCheck, Banknote } from 'lucide-react';
import { AdminCongratsControlTool } from './AdminCongratsControlTool';

interface AdminAppControlsPanelProps {
  searchFocusText?: string;
  searchFocusNonce?: number;
}

export const AdminAppControlsPanel: React.FC<AdminAppControlsPanelProps> = ({
  searchFocusText,
  searchFocusNonce,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const [config, setConfig] = useState<AppAdminConfig>(getAppConfig());
  const [cmsFlags, setCmsFlags] = useState(() => ({
    showPartners: getWebsiteConfig().showLendingPartners === true,
    showRbi: getWebsiteConfig().showRbiMentions === true,
  }));
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [qrBusy, setQrBusy] = useState<boolean>(false);

  // Targeted Bulk Notification & Campaign Broadcast State
  const [campaignSegment, setCampaignSegment] =
    useState<AdminBulkCampaignRecord['segment']>('all');
  const [campaignTitle, setCampaignTitle] = useState<string>('');
  const [campaignMessage, setCampaignMessage] = useState<string>('');
  const [alsoUpdateBanner, setAlsoUpdateBanner] = useState<boolean>(false);
  const [triggerDevicePush, setTriggerDevicePush] = useState<boolean>(true);
  const [clientsTick, setClientsTick] = useState<number>(0);
  const [previewReceiptModal, setPreviewReceiptModal] = useState<{
    url: string;
    title: string;
    subtitle: string;
  } | null>(null);
  const [customHeaderHexDraft, setCustomHeaderHexDraft] = useState<string>(
    () => normalizeHexColor(getAppConfig().clientHeaderCustomHex)
  );
  const [quickVerifyAppId, setQuickVerifyAppId] = useState<string>('');

  useEffect(() => {
    const onSync = () => {
      const latestCfg = getAppConfig();
      setConfig(latestCfg);
      if (latestCfg.clientHeaderCustomHex) {
        setCustomHeaderHexDraft(normalizeHexColor(latestCfg.clientHeaderCustomHex));
      }
      const liveCms = getWebsiteConfig();
      setCmsFlags({
        showPartners: liveCms.showLendingPartners === true,
        showRbi: liveCms.showRbiMentions === true,
      });
      setClientsTick((n) => n + 1);
    };
    window.addEventListener('vittriddhi_storage_update', onSync);
    return () => window.removeEventListener('vittriddhi_storage_update', onSync);
  }, []);

  useEffect(() => {
    const query = (searchFocusText || '').trim().toLowerCase();
    if (!query || !panelRef.current) return;

    let clearHighlightTimer: number | undefined;
    let targetCard: HTMLElement | null = null;
    const highlightClasses = [
      'ring-4',
      'ring-amber-400',
      'bg-amber-50/90',
      'dark:bg-amber-950/40',
      'transition-all',
      'duration-300',
    ];

    const timer = window.setTimeout(() => {
      const root = panelRef.current;
      if (!root) return;
      const candidates = Array.from(
        root.querySelectorAll<HTMLElement>('strong, label, h2, h3, h4, span')
      );
      const exactLeaf =
        candidates.find((el) => (el.textContent || '').trim().toLowerCase() === query) ||
        candidates.find((el) => (el.textContent || '').trim().toLowerCase().includes(query));

      if (!exactLeaf) return;

      const cardCandidate = exactLeaf.closest<HTMLElement>('.rounded-xl, .rounded-2xl');
      targetCard =
        cardCandidate && cardCandidate.getBoundingClientRect().height < 420
          ? cardCandidate
          : exactLeaf.parentElement || exactLeaf;

      targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      targetCard.classList.add(...highlightClasses);

      clearHighlightTimer = window.setTimeout(() => {
        targetCard?.classList.remove(...highlightClasses);
      }, 3200);
    }, 120);

    return () => {
      window.clearTimeout(timer);
      if (clearHighlightTimer) window.clearTimeout(clearHighlightTimer);
      targetCard?.classList.remove(...highlightClasses);
    };
  }, [searchFocusText, searchFocusNonce]);

  const targetedRecipients = useMemo(() => {
    const allClients = getRegisteredClients();
    const allApps = getApplications();
    const now = Date.now();
    const hasLoanPhoneOrEmail = (c: typeof allClients[number]) => {
      const p = (c.phone || '').replace(/\D/g, '').slice(-10);
      const em = (c.email || '').trim().toLowerCase();
      return allApps.filter(
        (a) =>
          (p.length === 10 && a.customer.mobile.replace(/\D/g, '').slice(-10) === p) ||
          (em && a.customer.email.trim().toLowerCase() === em)
      );
    };

    return allClients.filter((c) => {
      const cApps = hasLoanPhoneOrEmail(c);
      if (campaignSegment === 'new_24h') {
        return now - new Date(c.createdAt).getTime() <= 24 * 60 * 60 * 1000;
      }
      if (campaignSegment === 'no_loan') {
        return cApps.length === 0;
      }
      if (campaignSegment === 'kyc_pending') {
        return c.kycStatus !== 'Verified' || c.bankStatementStatus !== 'Verified' || c.selfieStatus !== 'Verified';
      }
      if (campaignSegment === 'low_cibil') {
        return cApps.some(
          (a) => a.financials.estimatedCibilScore >= 500 && a.financials.estimatedCibilScore <= 620
        );
      }
      if (campaignSegment === 'approved_disbursed') {
        return cApps.some((a) => a.status === 'approved' || a.status === 'disbursed');
      }
      return true;
    });
  }, [campaignSegment, clientsTick]);

  const handleDispatchBulkCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    const title = campaignTitle.trim();
    const msg = campaignMessage.trim();
    if (!title || !msg) {
      flashNotice('Please enter both Campaign Title and Message before dispatching.');
      return;
    }
    const allApps = getApplications();
    const recipients = targetedRecipients;
    const timestamp = new Date().toISOString();

    const segmentLabels: Record<string, string> = {
      all: 'All Registered Clients',
      new_24h: 'New Registrations (Last 24h)',
      no_loan: 'Registered · No Loan Applied Yet',
      kyc_pending: 'KYC / Bank PDF / Selfie Pending',
      low_cibil: '500–620 Inclusion CIBIL Band',
      approved_disbursed: 'Approved & Disbursed Borrowers',
    };

    recipients.forEach((c) => {
      const p = (c.phone || '').replace(/\D/g, '').slice(-10);
      const em = (c.email || '').trim().toLowerCase();
      const matchedApp = allApps.find(
        (a) =>
          (p.length === 10 && a.customer.mobile.replace(/\D/g, '').slice(-10) === p) ||
          (em && a.customer.email.trim().toLowerCase() === em)
      );
      const partnerName: ClientNotification['partnerName'] =
        matchedApp?.assignedPartner && matchedApp.assignedPartner !== 'Unassigned'
          ? matchedApp.assignedPartner
          : 'Udaan Finance Desk';
      const notif: ClientNotification = {
        id: `CAMP-${Date.now()}-${c.id}`,
        ownerUid: c.ownerUid,
        applicationId: matchedApp?.id || `CLIENT-${c.id}`,
        clientName: `${c.firstName} ${c.lastName}`.trim(),
        clientEmail: c.email,
        clientPhone: c.phone,
        partnerName,
        title,
        message: msg,
        emailSubject: `[Udaan Finance] ${title}`,
        emailHighlights: [msg],
        channel: 'Admin Campaign',
        stage: triggerDevicePush || campaignSegment === 'approved_disbursed' ? 'approved' : 'submitted',
        createdAt: timestamp,
        isRead: false,
        sentBy: 'Admin Broadcast Desk',
        hasPdfAttachment: false,
      };
      addClientNotification(notif);
    });

    const record: AdminBulkCampaignRecord = {
      id: `BULK-${Date.now().toString().slice(-6)}`,
      segment: campaignSegment,
      segmentLabel: segmentLabels[campaignSegment] || campaignSegment,
      title,
      message: msg,
      sentCount: recipients.length,
      updatedBanner: alsoUpdateBanner,
      sentAt: timestamp,
      sentBy: 'Admin Desk',
    };

    const nextConfig: AppAdminConfig = {
      ...config,
      adminBroadcastBanner: alsoUpdateBanner ? `${title} — ${msg}` : config.adminBroadcastBanner,
      bulkCampaignHistory: [record, ...(config.bulkCampaignHistory || [])].slice(0, 15),
    };
    setConfig(nextConfig);
    saveAppConfig(nextConfig);
    setCampaignTitle('');
    setCampaignMessage('');
    flashNotice(
      `Dispatched "${title}" to ${recipients.length} targeted client(s)${
        alsoUpdateBanner ? ' & updated Home Announcement Banner' : ''
      }!`
    );
  };

  const flashNotice = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 3000);
  };

  const handleSaveGeneral = (e: React.FormEvent) => {
    e.preventDefault();
    saveAppConfig(config);
    flashNotice('All Mobile Client App widgets, banners & security switches updated live!');
  };

  const handleQuickToggle = (
    field: keyof AppAdminConfig,
    label: string,
    defaultTrue = true
  ) => {
    const currentOn = defaultTrue ? config[field] !== false : config[field] === true;
    const nextVal = !currentOn;
    if (field === 'showLendingPartnersBar') {
      setShowLendingPartnersMaster(Boolean(nextVal));
      setConfig((prev) => ({ ...prev, showLendingPartnersBar: Boolean(nextVal) }));
      flashNotice(`All Website & App Lending Partners: ${nextVal ? 'ON (Visible)' : 'OFF (Hidden)'}.`);
      return;
    }
    const next = { ...config, [field]: nextVal };
    setConfig(next);
    saveAppConfig(next);
    flashNotice(`${label}: ${nextVal ? 'Enabled' : 'Disabled'} for mobile clients.`);
  };

  const handleResetSmoothOnboardingDefaults = () => {
    const next: AppAdminConfig = {
      ...config,
      requireBiometricAppLock: false,
      skipBiometricOnFreshLogin: true,
      requireOnboardingVerificationGate: true,
      showGpsCardOnHome: false,
      showNewUserGuideChecklist: true,
      allowProfileEditAfterLogin: true,
      expandProfileEditorForNewUsers: true,
      enableAaInstantBankFetch: false,
      strictPincodeCityMatch: false,
      defaultNewUserCity: '',
      defaultNewUserSalary: 45000,
      defaultPreApprovedLimitNewUser: 300000,
      defaultNewUserEmployment: 'Salaried',
    };
    setConfig(next);
    saveAppConfig(next);
    flashNotice('Restored smooth new-user onboarding defaults & synced live to all Client Apps!');
  };

  const handleProductChange = (
    productId: string,
    field: keyof LoanProductConfig,
    value: string | number | boolean
  ) => {
    const updated = updateLoanProductConfig(productId, { [field]: value } as any);
    setConfig(updated);
    flashNotice('Loan product offer updated in Client App.');
  };

  const handleUploadCompanyQr = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQrBusy(true);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 420;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(120, Math.round(img.width * scale));
        const height = Math.max(120, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
          const next: AppAdminConfig = {
            ...config,
            companyPaymentQrImage: dataUrl,
            companyQrUpdatedAt: new Date().toISOString(),
          };
          setConfig(next);
          saveAppConfig(next);
          flashNotice('New Company Payment QR uploaded & published live to all Client Apps!');
        }
        setQrBusy(false);
      };
      img.onerror = () => {
        setQrBusy(false);
        flashNotice('Could not read QR image file. Please select a valid PNG or JPG QR.');
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleResetDefaultQr = () => {
    const next: AppAdminConfig = {
      ...config,
      companyPaymentQrImage: '',
      companyQrUpdatedAt: new Date().toISOString(),
    };
    setConfig(next);
    saveAppConfig(next);
    flashNotice('Company QR reset to crisp auto-generated UPI QR.');
  };

  const handlePublishQrDesk = () => {
    const next: AppAdminConfig = {
      ...config,
      companyQrUpdatedAt: new Date().toISOString(),
    };
    setConfig(next);
    saveAppConfig(next);
    flashNotice('Company QR, UPI ID & ₹' + (next.documentationFeeAmount ?? 999) + ' Documentation Fee published live!');
  };

  const handleBulkDocFeeVisibility = (enable: boolean) => {
    const feeAmt = config.documentationFeeAmount ?? 999;
    const nowIso = new Date().toISOString();
    const allApps = getApplications();
    let count = 0;
    allApps.forEach((app) => {
      if (app.status === 'rejected' || app.status === 'disbursed') return;
      const dc = app.disbursalChecklist || {
        pennyDropVerified: false,
        eMandateStatus: 'Not Started' as const,
      };
      if (dc.docFeeStatus === 'Verified Paid') return;
      if (enable && app.status !== 'approved') return;
      if (Boolean(dc.docFeeEnabledByAdmin) === enable) return;
      updateApplication(app.id, {
        disbursalChecklist: {
          ...dc,
          docFeeEnabledByAdmin: enable,
          docFeeEnabledAt: enable ? nowIso : undefined,
          docFeeAmount: dc.docFeeAmount || feeAmt,
          docFeeStatus: dc.docFeeStatus || 'Pending Payment',
        },
      });
      count += 1;
    });
    if (!enable && config.enableDocFeePaymentPage === true) {
      const next = { ...config, enableDocFeePaymentPage: false };
      setConfig(next);
      saveAppConfig(next);
    }
    setClientsTick((n) => n + 1);
    flashNotice(
      enable
        ? `Enabled ₹${feeAmt} QR Payment option on ${count} approved unpaid file(s)!`
        : `Hidden ₹${feeAmt} QR Payment option on ${count} unpaid file(s) & paused Global Pre-Approval QR.`
    );
  };

  const handleVerifyOrResetDocFeeInDesk = (appId: string, action: 'verify' | 'reset') => {
    const targetApp = getApplications().find((a) => a.id === appId);
    if (!targetApp) return;
    const dc = targetApp.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const nowIso = new Date().toISOString();
    const feeAmt = dc.docFeeAmount || config.documentationFeeAmount || 999;
    const utrNote = dc.docFeeUtr ? ` (UTR: ${dc.docFeeUtr})` : '';

    if (action === 'verify') {
      const updated = updateApplication(targetApp.id, {
        disbursalChecklist: {
          ...dc,
          docFeeEnabledByAdmin: true,
          docFeeAmount: feeAmt,
          docFeeStatus: 'Verified Paid',
          docFeeVerifiedAt: nowIso,
          docFeeAdminRemark: undefined,
        },
        timeline: [
          {
            id: `tl-${Date.now()}`,
            timestamp: nowIso,
            title: `₹${feeAmt} Documentation Fee Verified Paid`,
            description: `Admin accounts desk confirmed receipt of ₹${feeAmt} payment${utrNote}.`,
            actor: 'Udaan Finance Accounts Desk',
            stage: targetApp.status,
            isClientVisible: true,
          },
          ...targetApp.timeline,
        ],
      });
      if (updated) {
        const notif = buildNotificationForApplication(
          updated,
          `₹${feeAmt} Documentation Fee Verified ✓ (${updated.id})`,
          `Your ₹${feeAmt} documentation payment${utrNote} is confirmed by Udaan Finance.`,
          'Udaan Finance Accounts Desk'
        );
        addClientNotification(notif);
        void sendTransactionalEmailApi({
          toEmail: notif.clientEmail,
          toName: notif.clientName,
          subject: notif.emailSubject,
          textBody: formatFormalEmailText(notif, updated),
          htmlBody: buildPremiumBankingEmailHtml(notif, updated),
          applicationId: updated.id,
        });
        void emitFinTechWebhookEvent({
          eventType: 'documentation_fee.verified',
          applicationId: updated.id,
          partnerName: updated.assignedPartner,
          status: updated.status,
          summary: `Admin verified ₹${feeAmt} documentation fee${utrNote}`,
        });
      }
      flashNotice(`₹${feeAmt} marked Verified Paid for ${targetApp.customer.fullName} (${targetApp.id})!`);
    } else {
      updateApplication(targetApp.id, {
        disbursalChecklist: {
          ...dc,
          docFeeEnabledByAdmin: true,
          docFeeAmount: feeAmt,
          docFeeStatus: 'Pending Payment',
          docFeeAdminRemark:
            'Please upload a clear payment screenshot or valid 12-digit UTR after paying ₹' + feeAmt + '.',
        },
        timeline: [
          {
            id: `tl-${Date.now()}`,
            timestamp: nowIso,
            title: `₹${feeAmt} Payment Proof Re-upload Requested`,
            description: `Admin requested customer to re-submit valid UTR / payment screenshot for ₹${feeAmt} fee.`,
            actor: 'Udaan Finance Accounts Desk',
            stage: targetApp.status,
            isClientVisible: true,
          },
          ...targetApp.timeline,
        ],
      });
      flashNotice(`Reset ₹${feeAmt} status to Pending Payment for ${targetApp.customer.fullName}.`);
    }
    setClientsTick((n) => n + 1);
  };

  const clientFeatureToggles: {
    key: keyof AppAdminConfig;
    label: string;
    desc: string;
  }[] = [
    {
      key: 'showGlobalSearchBar',
      label: 'Global Smart Search Bar',
      desc: 'Search loans, banks, File IDs & CIBIL on Home screen',
    },
    {
      key: 'showUdaanPayUpiBanner',
      label: 'Udaan Pay UPI Cashback Banner',
      desc: 'UPI disbursal & cashback promo card on Home & Account',
    },
    {
      key: 'showOnboardingRing',
      label: '0% -> 100% Onboarding Ring',
      desc: 'Eligibility, KYC & Profile progress ring widget',
    },
    {
      key: 'showLendingPartnersBar',
      label: '8 Lending Partners Slider',
      desc: 'Horizontal swipe partner showcase & directory',
    },
    {
      key: 'showCibilChecker',
      label: 'Free Soft CIBIL Gauge & Checker',
      desc: 'Zero-impact CIBIL semicircle gauge & score band check',
    },
    {
      key: 'showBankCompare',
      label: '2-Bank Side-by-Side Compare',
      desc: 'Interest, speed & CIBIL cutoff comparison tool',
    },
    {
      key: 'showEmiCalculator',
      label: 'EMI & RBI KFS Calculator',
      desc: 'Monthly EMI slider with Net Bank Credit preview',
    },
    {
      key: 'showRepaymentPlanner',
      label: 'Loan Repayment & Prepayment Planner',
      desc: 'Interactive early prepayment simulator showing interest & tenure savings',
    },
    {
      key: 'showRmCallbackCard',
      label: '15-Min RM Callback Card',
      desc: 'Urgent Relationship Manager call request strip',
    },
    {
      key: 'showReferAndEarn',
      label: 'Refer & Earn Rewards',
      desc: 'Referral code sharing & cash bonus strip',
    },
    {
      key: 'showCreditCardChecker',
      label: 'Lifetime Free Credit Card & Limit Checker',
      desc: 'Instant credit card limit & Rupay/Visa card application widget',
    },
    {
      key: 'showRewardPoints',
      label: 'Udaan Reward Points Wallet',
      desc: 'Loyalty points wallet redeemable against fees',
    },
    {
      key: 'showBorrowerQrPass',
      label: 'Borrower Digital QR Pass',
      desc: 'Top-bar & Account QR pass for fast desk verification',
    },
    {
      key: 'showHelpSupportShortcut',
      label: 'Header Help (?) & FAQ Hub',
      desc: 'Quick help icon in app bar and support drawer',
    },
    {
      key: 'showCommPreferences',
      label: 'Communication Opt-Out Toggle',
      desc: 'Allow clients to toggle SMS/WhatsApp promo alerts',
    },
    {
      key: 'showPolicyReader',
      label: 'About, Legal & GRO Policy Reader',
      desc: 'Bilingual policy pages & HTML downloader in Settings',
    },
    {
      key: 'showInstallAppBanner',
      label: 'Install App Card in Account',
      desc: 'Full-width mobile app install & share card',
    },
    {
      key: 'requireSmsPermissionOnInstall',
      label: 'SMS Verification Permission Prompt on App Install',
      desc: 'Ask new app installs for explicit financial SMS metadata consent (syncs approved clients to SMS Vault)',
    },
    {
      key: 'showKycDocumentWizard',
      label: 'Profile KYC Document Upload Wizard',
      desc: 'Interactive step-by-step KYC checklist & uploader inside Profile tab',
    },
    {
      key: 'redirectToDocFeeAfterSubmit',
      label: 'Auto-Redirect to ₹999 Payment Page (After Step 5)',
      desc: 'Automatically opens the Company ₹999 Payment QR page right after Step 5 Docs & Submit',
    },
    {
      key: 'enableDocFeePaymentPage',
      label: 'Enable ₹999 Company Payment Page (Pre-Approval)',
      desc: 'Allow newly submitted & under-review files to pay the ₹999 company QR fee before approval',
    },
  ];

  return (
    <div ref={panelRef} className="space-y-6">
      {savedNotice && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Single-Command Master Loan Verification Box (Verify All Readiness Steps) */}
      {(() => {
        const verifiableApps = getApplications().filter((a) => a.status !== 'rejected');
        const selectedVerifyApp =
          verifiableApps.find((a) => a.id === quickVerifyAppId) || verifiableApps[0];
        return (
          <div className="bg-gradient-to-br from-emerald-50 via-white to-teal-50/70 dark:from-emerald-950/35 dark:via-slate-900 dark:to-teal-950/25 rounded-2xl border-2 border-emerald-300/80 dark:border-emerald-800 shadow-xs p-5 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                    <span>Single-Command Verify All (KYC → Deposit → e-NACH → Bank Ready)</span>
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Kisi bhi loan file ko select karke 1 click me saare Disbursal Readiness steps (KYC ✓, Sanction/KFS ✓, ₹999 Deposit ✓, Penny-Drop ✓, e-NACH ✓, Bank Transfer Ready ✓) ek saath verify karein.
                  </p>
                </div>
              </div>
            </div>

            {verifiableApps.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Abhi koi active ya pending loan application available nahi hai.
              </p>
            ) : (
              <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
                <select
                  aria-label="Select loan application to verify all steps"
                  value={selectedVerifyApp?.id || ''}
                  onChange={(e) => setQuickVerifyAppId(e.target.value)}
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-950 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {verifiableApps.map((app) => (
                    <option key={app.id} value={app.id}>
                      {app.id} · {app.customer.fullName} · {formatINR(app.sanctionDetails?.sanctionedAmount || app.loanRequest.requestedAmount)} · [{app.status.toUpperCase()}]
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!selectedVerifyApp}
                    onClick={() => {
                      if (!selectedVerifyApp) return;
                      const res = verifyAllDisbursalStepsForApplication(
                        selectedVerifyApp,
                        undefined,
                        { markDisbursed: false, includeDepositPaid: true }
                      );
                      setClientsTick((n) => n + 1);
                      flashNotice(res.summary);
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-xs"
                  >
                    <CheckCheck className="w-4 h-4" />
                    <span>Verify All Steps ✓</span>
                  </button>
                  <button
                    type="button"
                    disabled={!selectedVerifyApp}
                    onClick={() => {
                      if (!selectedVerifyApp) return;
                      const res = verifyAllDisbursalStepsForApplication(
                        selectedVerifyApp,
                        undefined,
                        { markDisbursed: true, includeDepositPaid: true }
                      );
                      setClientsTick((n) => n + 1);
                      flashNotice(res.summary);
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-amber-400 dark:hover:bg-amber-300 disabled:opacity-50 text-amber-300 dark:text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shadow-xs"
                  >
                    <Banknote className="w-4 h-4" />
                    <span>Verify All + Disburse ✓</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Search & Push Admin-Controlled Congratulations Popup + Banner + Doc Fee CTA */}
      <AdminCongratsControlTool
        allowSearch
        onUpdated={() => setClientsTick((n) => n + 1)}
        onToast={(msg) => flashNotice(msg)}
      />

      {/* Spotlight Card: Client App Top Header Color & Live Theme Switcher */}
      {(() => {
        const activeTheme = resolveClientHeaderTheme({
          ...config,
          clientHeaderCustomHex:
            config.clientHeaderThemePreset === 'custom'
              ? customHeaderHexDraft
              : config.clientHeaderCustomHex,
        });
        return (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-[#082958]/30 dark:border-sky-500/40 shadow-xs p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#082958] text-white flex items-center justify-center shrink-0">
                  <Palette className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                    <span>Client App Top Header Colour Studio (Live Switcher)</span>
                    <span className="text-[11px] font-mono font-bold text-[#082958] dark:text-sky-300">
                      Active: {activeTheme.label}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Default colour ab Blue set hai. Jab chahein ek click me Blue, White, Emerald ya koi bhi Custom Colour set karein — sabhi customers ke app me turant update ho jayega.
                  </p>
                </div>
              </div>
            </div>

            {/* Live Header Preview Bar */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Live Mobile App Header Preview
              </span>
              <div
                style={activeTheme.headerStyle}
                className={`rounded-2xl px-4 py-3 flex items-center justify-between gap-3 shadow-sm ${activeTheme.headerClassName}`}
              >
                <UdaanBlueLogo compact onDarkHeader={!activeTheme.isLight} />
                <div className="flex items-center gap-2 text-xs font-bold">
                  <span
                    className={`px-3 py-1 rounded-full ${
                      activeTheme.isLight
                        ? 'bg-[#082958] text-white'
                        : 'bg-white/20 text-white border border-white/25'
                    }`}
                  >
                    Loans &amp; Card
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] ${
                      activeTheme.isLight
                        ? 'bg-slate-100 text-slate-800 border border-slate-200'
                        : 'bg-white text-[#082958]'
                    }`}
                  >
                    HelpDesk
                  </span>
                </div>
              </div>
            </div>

            {/* Preset Swatches */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {CLIENT_HEADER_PRESETS.map((preset) => {
                const selected = (config.clientHeaderThemePreset || 'udaan_blue') === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      const next: AppAdminConfig = {
                        ...config,
                        clientHeaderThemePreset: preset.id,
                      };
                      setConfig(next);
                      saveAppConfig(next);
                      flashNotice(`Top header colour updated live to ${preset.label}!`);
                    }}
                    className={`min-h-[44px] p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-all ${
                      selected
                        ? 'border-[#082958] dark:border-amber-400 ring-2 ring-[#082958]/20 dark:ring-amber-400/25 bg-slate-50 dark:bg-slate-800'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-400 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: preset.swatchHex }}
                      className="w-6 h-6 rounded-lg border border-slate-300 dark:border-slate-600 shrink-0 shadow-2xs"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">
                        {preset.label}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 block">
                        {selected ? 'Selected' : preset.swatchHex}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Custom Hex Color Picker */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <label
                  htmlFor="admin-header-custom-color"
                  className="font-bold text-slate-800 dark:text-slate-200"
                >
                  Custom Colour Picker:
                </label>
                <input
                  id="admin-header-custom-color"
                  type="color"
                  value={customHeaderHexDraft}
                  onChange={(e) => {
                    const hex = normalizeHexColor(e.target.value);
                    setCustomHeaderHexDraft(hex);
                    setConfig((prev) => ({
                      ...prev,
                      clientHeaderThemePreset: 'custom',
                      clientHeaderCustomHex: hex,
                    }));
                  }}
                  className="w-10 h-9 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer bg-transparent p-0.5"
                />
                <input
                  type="text"
                  value={customHeaderHexDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomHeaderHexDraft(val);
                    if (/^#?[0-9A-Fa-f]{6}$/.test(val.trim())) {
                      setConfig((prev) => ({
                        ...prev,
                        clientHeaderThemePreset: 'custom',
                        clientHeaderCustomHex: normalizeHexColor(val),
                      }));
                    }
                  }}
                  placeholder="#082958"
                  className="w-28 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-slate-900 dark:text-white uppercase"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const validHex = normalizeHexColor(customHeaderHexDraft);
                    setCustomHeaderHexDraft(validHex);
                    const next: AppAdminConfig = {
                      ...config,
                      clientHeaderThemePreset: 'custom',
                      clientHeaderCustomHex: validHex,
                    };
                    setConfig(next);
                    saveAppConfig(next);
                    flashNotice(`Custom top header colour ${validHex} published live!`);
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#082958] hover:bg-[#0B3570] text-white font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Apply Custom Colour</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustomHeaderHexDraft('#082958');
                    const next: AppAdminConfig = {
                      ...config,
                      clientHeaderThemePreset: 'udaan_blue',
                      clientHeaderCustomHex: '#082958',
                    };
                    setConfig(next);
                    saveAppConfig(next);
                    flashNotice('Top header reset to default Udaan Signature Blue!');
                  }}
                  className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-slate-700 dark:text-slate-200 font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Blue</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Spotlight Card: Floating Direct WhatsApp & 15-Min Quick Callback Dock Studio */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-emerald-300/80 dark:border-emerald-700/60 shadow-xs p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                <span>Floating Direct WhatsApp &amp; 15-Min Callback Dock Studio</span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                    config.showFloatingWidgetDock !== false
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {config.showFloatingWidgetDock !== false ? 'DOCK ACTIVE' : 'DOCK HIDDEN'}
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Website aur App ke niche right-side floating WhatsApp, 15-Min Quick Callback aur Quick Controls ko ek-ek karke ON/OFF aur customize karein.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                handleQuickToggle(
                  'showFloatingWidgetDock',
                  'Floating WhatsApp & Callback Dock',
                  true
                )
              }
              className={`min-h-[38px] px-3.5 py-2 rounded-xl font-black text-xs transition-colors whitespace-nowrap ${
                config.showFloatingWidgetDock !== false
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100'
              }`}
            >
              {config.showFloatingWidgetDock !== false ? 'Master Dock: ON' : 'Master Dock: OFF'}
            </button>
            <button
              type="button"
              onClick={() => {
                saveAppConfig(config);
                flashNotice('Floating WhatsApp & 15-Min Callback dock labels saved live!');
              }}
              className="min-h-[38px] px-4 py-2 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-black text-xs rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Dock Settings</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {(
            [
              {
                key: 'showFloatingCallbackButton',
                title: 'Show 15-Min Quick Callback Button',
                desc: 'Customer apna naam & number daalkar 15-min callback book kar sake.',
              },
              {
                key: 'showFloatingWhatsappButton',
                title: 'Show Direct WhatsApp Button',
                desc: '1-tap me direct aapke WhatsApp HelpDesk par chat open kare.',
              },
              {
                key: 'showFloatingQuickControlsButton',
                title: 'Show Quick Controls Menu (⋮)',
                desc: 'Theme switch, Full Screen & App Install shortcut button.',
              },
            ] as const
          ).map((item) => {
            const isOn = config[item.key] !== false;
            return (
              <div
                key={item.key}
                className={`p-3 rounded-xl border flex items-center justify-between gap-2.5 ${
                  isOn
                    ? 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-300 dark:border-emerald-700/60'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="min-w-0">
                  <strong className="text-slate-900 dark:text-white block text-xs leading-snug">
                    {item.title}
                  </strong>
                  <span className="text-[11px] text-slate-600 dark:text-slate-400 block leading-snug mt-0.5">
                    {item.desc}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleQuickToggle(item.key, item.title, true)}
                  className={`min-h-[34px] px-3 py-1.5 rounded-lg font-black text-[11px] shrink-0 transition-colors ${
                    isOn
                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {isOn ? 'ON' : 'OFF'}
                </button>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs pt-1">
          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Callback Button Label (Desktop)
            </label>
            <input
              type="text"
              value={config.floatingCallbackButtonLabel ?? '15-Min Call'}
              onChange={(e) =>
                setConfig({ ...config, floatingCallbackButtonLabel: e.target.value })
              }
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-semibold"
            />
          </div>
          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Callback Drawer Headline
            </label>
            <input
              type="text"
              value={config.floatingCallbackDrawerTitle ?? '15-Min Quick Callback'}
              onChange={(e) =>
                setConfig({ ...config, floatingCallbackDrawerTitle: e.target.value })
              }
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-semibold"
            />
          </div>
          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Callback Advisor Subtitle
            </label>
            <input
              type="text"
              value={config.floatingCallbackAdvisorSubtitle ?? 'Senior Loan Advisor'}
              onChange={(e) =>
                setConfig({ ...config, floatingCallbackAdvisorSubtitle: e.target.value })
              }
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Callback Form Submit Button Text
            </label>
            <input
              type="text"
              value={config.floatingCallbackSubmitLabel ?? 'Request Call in 15 Mins'}
              onChange={(e) =>
                setConfig({ ...config, floatingCallbackSubmitLabel: e.target.value })
              }
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-semibold"
            />
          </div>
          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              WhatsApp Button Label
            </label>
            <input
              type="text"
              value={config.floatingWhatsappButtonLabel ?? 'WhatsApp'}
              onChange={(e) =>
                setConfig({ ...config, floatingWhatsappButtonLabel: e.target.value })
              }
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-semibold"
            />
          </div>
          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1 flex items-center gap-1">
              <PhoneCall className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>WhatsApp Pre-Filled Message</span>
            </label>
            <input
              type="text"
              value={
                config.floatingWhatsappPrefillText ??
                'Hello Udaan Finance HelpDesk, I need quick assistance with my Loan Application / Eligibility.'
              }
              onChange={(e) =>
                setConfig({ ...config, floatingWhatsappPrefillText: e.target.value })
              }
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
        </div>
      </div>

      {/* Spotlight Card: Client Biometric App Lock (FaceID / Fingerprint + mPIN) */}
      <div className="bg-slate-900 dark:bg-slate-900 text-white rounded-2xl border border-amber-400/50 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-center shrink-0">
            {config.requireBiometricAppLock === true ? (
              <Fingerprint className="w-6 h-6 text-amber-400" />
            ) : (
              <ScanFace className="w-6 h-6 text-slate-400" />
            )}
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <strong className="text-sm sm:text-base font-extrabold text-white">
                Client Biometric App Lock (Face ID / Fingerprint / mPIN)
              </strong>
              <span className="font-mono text-amber-300 font-bold">
                {config.requireBiometricAppLock === true ? 'ACTIVE FOR ALL CLIENTS' : 'DISABLED'}
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
              Jab yeh ON rehta hai, client ka portal khulne se pehle phone ka <strong>Face ID / Fingerprint Sensor (WebAuthn Passkey)</strong> ya <strong>4-Digit Security mPIN (Default: 2026)</strong> verify hota hai. Client apne App me <em>Profile → Biometric Lock &amp; Security</em> se Face ID/Fingerprint enroll kar sakte hain.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            handleQuickToggle('requireBiometricAppLock', 'Biometric App Lock (FaceID / Fingerprint)', false)
          }
          className={`min-h-[44px] px-5 py-2.5 rounded-xl font-black text-xs shrink-0 transition-colors whitespace-nowrap ${
            config.requireBiometricAppLock === true
              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
          }`}
        >
          {config.requireBiometricAppLock === true
            ? 'Face ID / Fingerprint Lock: ON (Tap to Disable)'
            : 'Face ID / Fingerprint Lock: OFF (Tap to Enable)'}
        </button>
      </div>

      {/* Spotlight Master Shield: 1-Click Hide All / Show All RBI & Lending Partners */}
      <div className="bg-slate-950 text-white rounded-2xl border-2 border-amber-400/60 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-center shrink-0">
            {!cmsFlags.showPartners && !cmsFlags.showRbi ? (
              <EyeOff className="w-6 h-6 text-amber-400" />
            ) : (
              <Eye className="w-6 h-6 text-emerald-400" />
            )}
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <strong className="text-sm sm:text-base font-extrabold text-white">
                1-Click Master Shield: RBI Name &amp; All 8 Lending Partners
              </strong>
              <span
                className={`px-2 py-0.5 rounded font-mono text-[10px] font-black uppercase whitespace-nowrap ${
                  !cmsFlags.showPartners && !cmsFlags.showRbi
                    ? 'bg-amber-400 text-slate-950'
                    : cmsFlags.showPartners && cmsFlags.showRbi
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-sky-400 text-slate-950'
                }`}
              >
                {!cmsFlags.showPartners && !cmsFlags.showRbi
                  ? 'ALL HIDDEN EVERYWHERE'
                  : cmsFlags.showPartners && cmsFlags.showRbi
                  ? 'ALL VISIBLE'
                  : 'PARTIAL MODE'}
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
              Single click me poori Website, Customer Portal, Calculators, FAQs, Emails aur PDFs se <strong>RBI ka naam aur sabhi 8 Lending Partners</strong> hide karein ya wapas ON karke sabko dikhayein.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setHideAllRbiAndPartnersMaster(true);
              setCmsFlags({ showPartners: false, showRbi: false });
              setConfig((prev) => ({ ...prev, showLendingPartnersBar: false }));
              flashNotice('1-Click Hide Applied: RBI + All 8 Lending Partners hidden across Website, App, Emails & PDFs!');
            }}
            className={`min-h-[44px] px-4 py-2.5 rounded-xl font-black text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              !cmsFlags.showPartners && !cmsFlags.showRbi
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
            }`}
          >
            <EyeOff className="w-4 h-4 shrink-0" />
            <span>Hide All RBI &amp; Partners (1-Click)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setHideAllRbiAndPartnersMaster(false);
              setCmsFlags({ showPartners: true, showRbi: true });
              setConfig((prev) => ({ ...prev, showLendingPartnersBar: true }));
              flashNotice('1-Click Show Applied: RBI & All 8 Lending Partners restored everywhere!');
            }}
            className={`min-h-[44px] px-4 py-2.5 rounded-xl font-black text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              cmsFlags.showPartners && cmsFlags.showRbi
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            <Eye className="w-4 h-4 shrink-0" />
            <span>Show All RBI &amp; Partners (1-Click)</span>
          </button>
        </div>
      </div>

      {/* Control Center: New User Onboarding, Smooth UX & Signup Defaults */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-emerald-300 dark:border-emerald-700/60 shadow-xs p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                <span>New User Onboarding &amp; Smooth Portal Controls</span>
                <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-black uppercase">
                  All Portal Fixes
                </span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Har new customer experience setting yahan se 1-tap me ON/OFF aur customize karein — changes turant sabhi Customer Portals me sync hote hain.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetSmoothOnboardingDefaults}
            className="min-h-[38px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Smooth Defaults</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {(
            [
              {
                key: 'showNewUserGuideChecklist',
                defaultTrue: true,
                title: '3-Step New User Guide on Home',
                desc: 'Naye users ko Home par Step 1 (Profile + PAN) -> Step 2 (KYC Docs) -> Step 3 (Apply) card dikhaye.',
              },
              {
                key: 'expandProfileEditorForNewUsers',
                defaultTrue: true,
                title: 'Auto-Expand Profile & PAN Form',
                desc: 'Agar user ka PAN, City ya PIN missing hai to Profile tab kholte hi Edit form apne aap khula mile.',
              },
              {
                key: 'allowProfileEditAfterLogin',
                defaultTrue: true,
                title: 'Allow Profile Editing After Login',
                desc: 'Client login ke baad Name, PAN, City, PIN & Salary update kar sake (KYC Verify hone tak).',
              },
              {
                key: 'skipBiometricOnFreshLogin',
                defaultTrue: true,
                title: 'Skip Biometric Right After Email OTP',
                desc: 'ON: Fresh Email OTP login ke turant baad dobara FaceID/mPIN screen na roke.',
              },
              {
                key: 'requireBiometricAppLock',
                defaultTrue: false,
                title: 'Require Biometric App Lock (mPIN)',
                desc: 'ON: Portal khulne se pehle Face ID / Fingerprint / 4-digit mPIN maange.',
              },
              {
                key: 'requireOnboardingVerificationGate',
                defaultTrue: true,
                title: 'Ask GPS Location Permission on App Open',
                desc: 'ON: App khulte hi customer se Live GPS location permission maange (bina home top card dikhaye).',
              },
              {
                key: 'showGpsCardOnHome',
                defaultTrue: false,
                title: 'Show Live GPS Shield Card on Home',
                desc: 'OFF (Recommended): Home top clean rakhe aur GPS sirf App Open ya Loan Apply par maange.',
              },
              {
                key: 'strictPincodeCityMatch',
                defaultTrue: false,
                title: 'Strict PIN Code vs City Match',
                desc: 'OFF: Alag city hone par 1-tap suggestion dikhaye; ON: Apply block kare.',
              },
              {
                key: 'enableAaInstantBankFetch',
                defaultTrue: false,
                title: 'Show Instant Bank Fetch (AA OTP)',
                desc: 'OFF: Sirf clean PDF/Photo Bank upload dikhaye; ON: AA OTP tab bhi dikhaye.',
              },
              {
                key: 'showFooterInApp',
                defaultTrue: false,
                title: 'Show Bottom Blue Footer Inside App',
                desc: 'OFF (Default): Login ke baad App ke andar neeche wala bada blue box hide rakhe (Website par hamesha dikhega). ON: App ke andar bhi show kare.',
              },
              {
                key: 'showRefundableDeposit',
                defaultTrue: true,
                title: 'Show Refundable Deposit in Profile',
                desc: 'ON (Default): Client Profile me ₹999 Refundable Deposit Balance aur self-service refund request screen dikhaye. OFF: Hide rakhe.',
              },
            ] as const
          ).map((ctrl) => {
            const isOn = ctrl.defaultTrue ? config[ctrl.key] !== false : config[ctrl.key] === true;
            return (
              <div
                key={ctrl.key}
                className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                  isOn
                    ? 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-300 dark:border-emerald-700/60'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="min-w-0">
                  <strong className="text-slate-900 dark:text-white block text-xs leading-snug">
                    {ctrl.title}
                  </strong>
                  <span className="text-[11px] text-slate-600 dark:text-slate-400 block leading-snug mt-0.5">
                    {ctrl.desc}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleQuickToggle(ctrl.key, ctrl.title, ctrl.defaultTrue)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg font-black text-[11px] shrink-0 transition-colors ${
                    isOn
                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600'
                  }`}
                >
                  {isOn ? 'ON' : 'OFF'}
                </button>
              </div>
            );
          })}
        </div>

        {/* Default Values Assigned on Fresh 3-Field Email OTP Registration */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <strong className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Fresh Signup Default Values (When New User Enters Only Name, Mobile &amp; Email)</span>
              </strong>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Leave Default City blank so customer enters their real City &amp; PIN after login (marked &quot;Profile Pending&quot; in Admin until completed).
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                saveAppConfig(config);
                flashNotice('New user default city, salary, limit & work type saved live!');
              }}
              className="min-h-[38px] px-4 py-2 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-black text-xs rounded-xl inline-flex items-center gap-1.5 shrink-0 self-start sm:self-auto whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save New User Defaults</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                Default City (Blank = Ask User)
              </label>
              <input
                type="text"
                value={config.defaultNewUserCity ?? ''}
                onChange={(e) => setConfig({ ...config, defaultNewUserCity: e.target.value })}
                placeholder="Blank (Ask after login)"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                Default Monthly Income (₹)
              </label>
              <input
                type="number"
                min={5000}
                step={5000}
                value={config.defaultNewUserSalary ?? 45000}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    defaultNewUserSalary: Math.max(5000, Number(e.target.value) || 45000),
                  })
                }
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold text-slate-900 dark:text-white tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                Default Estimated Limit (₹)
              </label>
              <input
                type="number"
                min={10000}
                step={10000}
                value={config.defaultPreApprovedLimitNewUser ?? 300000}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    defaultPreApprovedLimitNewUser: Math.max(10000, Number(e.target.value) || 300000),
                  })
                }
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold text-slate-900 dark:text-white tabular-nums"
              />
            </div>

            <div>
              <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                Default Work Type
              </label>
              <select
                value={config.defaultNewUserEmployment || 'Salaried'}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    defaultNewUserEmployment: e.target.value as AppAdminConfig['defaultNewUserEmployment'],
                  })
                }
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-semibold text-slate-900 dark:text-white"
              >
                <option value="Salaried">Salaried</option>
                <option value="Self Employed Professional">Self Employed Professional</option>
                <option value="Business Owner / MSME">Business Owner / MSME</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Credit Card Program & Check Credit Limit Settings */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-indigo-200 dark:border-indigo-700/60 shadow-xs p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                <span>Credit Card Program &amp; Bottom &quot;Check Credit Limit&quot; Settings</span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                    config.showCreditCardChecker !== false
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {config.showCreditCardChecker !== false ? 'LIVE AT BOTTOM' : 'HIDDEN'}
                </span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Yahan se Credit Card offer, Limit Range, Badge, Cashback aur Button text edit karke Save karein — sab kuch Client App ke niche &quot;Check Credit Limit&quot; me live update &amp; save hota hai.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() =>
                handleQuickToggle(
                  'showCreditCardChecker',
                  'Credit Card & Check Credit Limit',
                  true
                )
              }
              className={`min-h-[38px] px-3.5 py-2 rounded-xl font-black text-xs transition-colors whitespace-nowrap ${
                config.showCreditCardChecker !== false
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-800 dark:text-slate-100'
              }`}
            >
              {config.showCreditCardChecker !== false ? 'Widget: ON' : 'Widget: OFF'}
            </button>

            <button
              type="button"
              onClick={() => {
                const safeMin = Math.max(5000, Number(config.creditCardMinLimit) || 25000);
                const safeMax = Math.max(safeMin, Number(config.creditCardMaxLimit) || 500000);
                const updatedProducts = config.loanProducts.map((p) =>
                  p.id === 'prod-credit-card'
                    ? {
                        ...p,
                        maxAmountNumeric: safeMax,
                        maxAmountDisplay: formatINR(safeMax),
                        tenureOrRateSubtext:
                          config.creditCardCashbackText || p.tenureOrRateSubtext,
                      }
                    : p
                );
                const nextConfig: AppAdminConfig = {
                  ...config,
                  creditCardMinLimit: safeMin,
                  creditCardMaxLimit: safeMax,
                  loanProducts: updatedProducts,
                };
                setConfig(nextConfig);
                saveAppConfig(nextConfig);
                flashNotice(
                  'Credit Card & Check Credit Limit settings saved & synced live across Admin, Client App & Website!'
                );
              }}
              className="min-h-[38px] px-4 py-2 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-black text-xs rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save &amp; Publish Credit Card</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Card Program Title
            </label>
            <input
              type="text"
              value={config.creditCardProgramTitle ?? ''}
              onChange={(e) => setConfig({ ...config, creditCardProgramTitle: e.target.value })}
              placeholder="Lifetime Free Credit Card & Pre-Approved Limit"
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-medium"
            />
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Card Variant / Brand Name
            </label>
            <input
              type="text"
              value={config.creditCardDefaultPartner ?? ''}
              onChange={(e) => setConfig({ ...config, creditCardDefaultPartner: e.target.value })}
              placeholder="Udaan Platinum Visa Card"
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-medium"
            />
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Top Highlight Badge
            </label>
            <input
              type="text"
              value={config.creditCardBadgeText ?? ''}
              onChange={(e) => setConfig({ ...config, creditCardBadgeText: e.target.value })}
              placeholder="Lifetime Free · ₹0 Joining Fee"
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-medium"
            />
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Minimum Card Limit (₹)
            </label>
            <input
              type="number"
              min={5000}
              step={5000}
              value={config.creditCardMinLimit ?? 25000}
              onChange={(e) =>
                setConfig({
                  ...config,
                  creditCardMinLimit: Math.max(5000, Number(e.target.value) || 25000),
                })
              }
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono font-bold tabular-nums"
            />
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Max Pre-Approved Limit (₹)
            </label>
            <input
              type="number"
              min={10000}
              step={10000}
              value={config.creditCardMaxLimit ?? 500000}
              onChange={(e) =>
                setConfig({
                  ...config,
                  creditCardMaxLimit: Math.max(10000, Number(e.target.value) || 500000),
                })
              }
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono font-bold tabular-nums"
            />
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              CTA Button Text
            </label>
            <input
              type="text"
              value={config.creditCardCtaLabel ?? ''}
              onChange={(e) => setConfig({ ...config, creditCardCtaLabel: e.target.value })}
              placeholder="Check Credit Limit →"
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-bold"
            />
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Rewards / Cashback Subtext
            </label>
            <input
              type="text"
              value={config.creditCardCashbackText ?? ''}
              onChange={(e) => setConfig({ ...config, creditCardCashbackText: e.target.value })}
              placeholder="5% Cashback on Shopping, Fuel & Dining"
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-medium"
            />
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Annual / Joining Fee Note
            </label>
            <input
              type="text"
              value={config.creditCardAnnualFeeText ?? ''}
              onChange={(e) => setConfig({ ...config, creditCardAnnualFeeText: e.target.value })}
              placeholder="₹0 Joining & ₹0 Annual Fee"
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-medium"
            />
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Eligibility &amp; Soft-Check Note
            </label>
            <input
              type="text"
              value={config.creditCardEligibilityNote ?? ''}
              onChange={(e) => setConfig({ ...config, creditCardEligibilityNote: e.target.value })}
              placeholder="Instant soft limit check · Zero CIBIL impact"
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-medium"
            />
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Physical Card Delivery Fee (₹)
            </label>
            <input
              type="number"
              min={0}
              step={1}
              value={config.creditCardDeliveryFeeAmount ?? 499}
              onChange={(e) =>
                setConfig({
                  ...config,
                  creditCardDeliveryFeeAmount: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono font-bold tabular-nums"
            />
          </div>

          <div className="md:col-span-2">
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Card Delivery Fee Description (Shown on Checkout)
            </label>
            <input
              type="text"
              value={config.creditCardDeliveryFeeTitle ?? ''}
              onChange={(e) => setConfig({ ...config, creditCardDeliveryFeeTitle: e.target.value })}
              placeholder="Physical Udaan Card Printing & Insured Express Delivery Fee"
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-medium"
            />
          </div>
        </div>

        {/* Virtual Credit Card Visual Look & Network Studio */}
        {(() => {
          const cardVisual = resolveCreditCardVisualTheme(config.creditCardVisualTheme);
          const previewLast4 =
            (config.creditCardMaskedLast4 || '4912').replace(/\D/g, '').slice(-4) || '4912';
          return (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                    Virtual Credit Card Look, Colour Theme &amp; Network Studio
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Customer ko jo Platinum Credit Card screen par dikhta hai uska colour theme, VISA/RuPay/Mastercard badge, NFC icon aur card numbers yahan se control karein.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleQuickToggle(
                      'creditCardShowContactlessIcon',
                      'Card Contactless NFC Icon',
                      true
                    )
                  }
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg font-black text-[11px] shrink-0 transition-colors ${
                    config.creditCardShowContactlessIcon !== false
                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {config.creditCardShowContactlessIcon !== false
                    ? 'Contactless NFC Icon: ON'
                    : 'Contactless NFC Icon: OFF'}
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                {/* Live Card Preview */}
                <div className="lg:col-span-5">
                  <div
                    className={`rounded-2xl p-4 text-white border shadow-lg aspect-[1.65/1] flex flex-col justify-between ${cardVisual.gradientClass} ${cardVisual.borderClass}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className={`text-base font-black italic ${cardVisual.accentTextClass}`}>
                          {config.creditCardIssuerWordmark || 'udaan'}
                        </span>
                        <span className={`text-[9px] font-bold uppercase tracking-widest ${cardVisual.subTextClass}`}>
                          {config.creditCardTierTag || 'Platinum'}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-300 truncate max-w-[120px]">
                        {config.creditCardDefaultPartner || 'Udaan Platinum Visa Card'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="w-9 h-6 rounded bg-gradient-to-br from-[#FDE68A] via-[#F59E0B] to-[#B45309] border border-amber-200/80" />
                      <div className="text-right">
                        <span className={`text-[9px] uppercase block ${cardVisual.subTextClass}`}>
                          Up to Limit
                        </span>
                        <span className="text-sm font-black font-mono tabular-nums">
                          {formatINR(config.creditCardMaxLimit ?? 500000)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-end justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs tracking-widest text-slate-200 block">
                          ••••  ••••  ••••  {previewLast4}
                        </span>
                        <span className="text-[10px] font-mono uppercase text-slate-300">
                          RAJESH SHARMA · {config.creditCardValidThru || '12/31'}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-sm font-black italic leading-none block">
                          {config.creditCardNetworkLabel || 'VISA'}
                        </span>
                        <span className={`text-[8px] font-bold uppercase tracking-widest ${cardVisual.accentTextClass}`}>
                          {config.creditCardTierLabel || 'Infinite'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card Studio Controls */}
                <div className="lg:col-span-7 space-y-3 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {CREDIT_CARD_VISUAL_THEMES.map((theme) => {
                      const active =
                        (config.creditCardVisualTheme || 'midnight_platinum') === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => {
                            const next: AppAdminConfig = {
                              ...config,
                              creditCardVisualTheme: theme.id,
                            };
                            setConfig(next);
                            saveAppConfig(next);
                            flashNotice(`Virtual Credit Card look changed to ${theme.label}!`);
                          }}
                          className={`p-2 rounded-xl border text-left flex items-center gap-2 transition-all ${
                            active
                              ? 'border-[#082958] dark:border-amber-400 ring-2 ring-[#082958]/20 bg-slate-50 dark:bg-slate-800'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                          }`}
                        >
                          <span
                            style={{ backgroundColor: theme.swatchHex }}
                            className="w-5 h-5 rounded-md border border-white/30 shrink-0"
                          />
                          <span className="text-[11px] font-bold text-slate-900 dark:text-white leading-tight">
                            {theme.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Card Network
                      </label>
                      <select
                        value={config.creditCardNetworkLabel || 'VISA'}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            creditCardNetworkLabel: e.target.value as AppAdminConfig['creditCardNetworkLabel'],
                          })
                        }
                        className="w-full p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-bold text-slate-900 dark:text-white"
                      >
                        <option value="VISA">VISA</option>
                        <option value="RuPay">RuPay</option>
                        <option value="Mastercard">Mastercard</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Network Tier Label
                      </label>
                      <input
                        type="text"
                        value={config.creditCardTierLabel ?? 'Infinite'}
                        onChange={(e) =>
                          setConfig({ ...config, creditCardTierLabel: e.target.value })
                        }
                        placeholder="Infinite / Select"
                        className="w-full p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Issuer Wordmark
                      </label>
                      <input
                        type="text"
                        value={config.creditCardIssuerWordmark ?? 'udaan'}
                        onChange={(e) =>
                          setConfig({ ...config, creditCardIssuerWordmark: e.target.value })
                        }
                        className="w-full p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Top Tier Tag
                      </label>
                      <input
                        type="text"
                        value={config.creditCardTierTag ?? 'Platinum'}
                        onChange={(e) =>
                          setConfig({ ...config, creditCardTierTag: e.target.value })
                        }
                        className="w-full p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Preview Last 4 Digits
                      </label>
                      <input
                        type="text"
                        maxLength={4}
                        value={config.creditCardMaskedLast4 ?? '4912'}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            creditCardMaskedLast4: e.target.value.replace(/\D/g, '').slice(0, 4),
                          })
                        }
                        className="w-full p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold text-slate-900 dark:text-white tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Valid Thru (MM/YY)
                      </label>
                      <input
                        type="text"
                        maxLength={5}
                        value={config.creditCardValidThru ?? '12/31'}
                        onChange={(e) =>
                          setConfig({ ...config, creditCardValidThru: e.target.value })
                        }
                        className="w-full p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold text-slate-900 dark:text-white tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Section 0: Corporate Payment QR & ₹999 Documentation Fee Desk */}
      {(() => {
        const feeAmt = config.documentationFeeAmount ?? 999;
        const upiId = config.companyUpiId || 'udaanfinance.corp@icici';
        const upiName = config.companyUpiName || 'Udaan Finance Private Limited';
        const bankLabel = config.companyBankAccountLabel || 'ICICI Bank · Corporate Current A/C · BKC Mumbai';
        const qrCells = buildQrMatrixCells(`upi://pay?pa=${upiId}&pn=${upiName}&am=${feeAmt}&cu=INR`);

        return (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-amber-300 dark:border-amber-500/50 shadow-xs p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Corporate Payment QR Desk (₹999 Doc Fee + 3% &amp; 18% GST Processing Fee)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Upload or change the Company Payment QR &amp; UPI details anytime — changes sync live across ₹999 Documentation Fee and My Profile -&gt; My Loan Balance (3% + 18% GST).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handlePublishQrDesk}
                className="px-4 py-2 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 text-xs font-bold rounded-lg flex items-center gap-1.5 self-start sm:self-auto shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save &amp; Publish QR Live</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                    Documentation Fee Amount (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={feeAmt}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        documentationFeeAmount: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                    Company UPI ID (VPA)
                  </label>
                  <input
                    type="text"
                    value={upiId}
                    onChange={(e) => setConfig({ ...config, companyUpiId: e.target.value })}
                    placeholder="udaanfinance.corp@icici"
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                    Beneficiary / Payee Name
                  </label>
                  <input
                    type="text"
                    value={upiName}
                    onChange={(e) => setConfig({ ...config, companyUpiName: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-semibold text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                    Corporate Bank Account Label
                  </label>
                  <input
                    type="text"
                    value={bankLabel}
                    onChange={(e) =>
                      setConfig({ ...config, companyBankAccountLabel: e.target.value })
                    }
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                    Formal Fee Description Shown to Client
                  </label>
                  <input
                    type="text"
                    value={
                      config.documentationFeeTitle ||
                      'Documentation, Stamp Duty & Legal File Execution Fee'
                    }
                    onChange={(e) =>
                      setConfig({ ...config, documentationFeeTitle: e.target.value })
                    }
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                    e-Mandate Proof Upload Instructions (Shown to Client)
                  </label>
                  <input
                    type="text"
                    value={
                      config.mandateProofInstructions ||
                      'Upload 2–4 photos: UPI AutoPay screenshot, signed NACH form, cancelled cheque, or passbook photo.'
                    }
                    onChange={(e) =>
                      setConfig({ ...config, mandateProofInstructions: e.target.value })
                    }
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                  <span className="text-[10px] text-amber-700 dark:text-amber-300 block mt-1">
                    Note: The PCI-DSS / RBI safety notice warning against debit/credit card front/back photos remains permanently visible below your custom text.
                  </span>
                </div>

                <div className="sm:col-span-2 flex flex-wrap items-center gap-2.5 pt-1">
                  <label className="relative overflow-hidden px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-xl cursor-pointer inline-flex items-center gap-2 text-xs shadow-2xs">
                    <Upload className="w-4 h-4" />
                    <span>
                      {qrBusy
                        ? 'Processing QR...'
                        : config.companyPaymentQrImage
                        ? 'Change / Upload New Company QR'
                        : 'Upload Custom Company QR Image'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadCompanyQr}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                    />
                  </label>

                  {config.companyPaymentQrImage && (
                    <button
                      type="button"
                      onClick={handleResetDefaultQr}
                      className="px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold rounded-xl inline-flex items-center gap-1.5 text-xs"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Use Auto UPI QR</span>
                    </button>
                  )}

                  {config.companyQrUpdatedAt && (
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Last Updated: {new Date(config.companyQrUpdatedAt).toLocaleString('en-IN')}
                    </span>
                  )}
                </div>

                {/* Admin Control Toggles */}
                <div className="sm:col-span-2 grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {[
                    {
                      key: 'autoEnableDocFeeOnApprove' as const,
                      value: config.autoEnableDocFeeOnApprove !== false,
                      title: 'Auto-Enable on Approval',
                      desc: `ON: Every loan you Approve unlocks ₹${feeAmt} QR automatically.`,
                    },
                    {
                      key: 'enableDocFeePaymentPage' as const,
                      value: config.enableDocFeePaymentPage === true,
                      title: `Global ₹${feeAmt} Pre-Approval QR`,
                      desc: `ON: Show ₹${feeAmt} Pay Card on Home & Tracker for ALL active files.`,
                    },
                    {
                      key: 'redirectToDocFeeAfterSubmit' as const,
                      value: config.redirectToDocFeeAfterSubmit === true,
                      title: 'Auto-Open QR After Apply',
                      desc: `ON: Immediately open ₹${feeAmt} QR screen right after customer submits loan.`,
                    },
                  ].map((ctrl) => {
                    const isOn = ctrl.value;
                    return (
                      <div
                        key={ctrl.key}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-2.5 transition-colors ${
                          isOn
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700/60'
                            : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <strong className="text-slate-900 dark:text-white block text-xs leading-snug">
                            {ctrl.title}
                          </strong>
                          <span className="text-[11px] text-slate-600 dark:text-slate-400 block leading-snug mt-0.5">
                            {ctrl.desc}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (ctrl.key === 'autoEnableDocFeeOnApprove') {
                              const nextVal = !(config.autoEnableDocFeeOnApprove !== false);
                              const next = { ...config, autoEnableDocFeeOnApprove: nextVal };
                              setConfig(next);
                              saveAppConfig(next);
                              flashNotice(`${ctrl.title}: ${nextVal ? 'ON' : 'OFF'}`);
                            } else {
                              handleQuickToggle(ctrl.key, ctrl.title);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg font-black text-[11px] shrink-0 transition-colors ${
                            isOn
                              ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                              : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600'
                          }`}
                        >
                          {isOn ? 'ON' : 'OFF'}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Admin Controls for ₹999 Trust Card, Written Refund Guarantee, GST & Legal Details */}
                <div className="sm:col-span-2 p-3.5 rounded-2xl bg-[#FFFDF7] dark:bg-slate-800/60 border border-amber-300/80 dark:border-amber-700/60 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-200/70 dark:border-slate-700 pb-2">
                    <div>
                      <strong className="text-slate-900 dark:text-white block text-xs">
                        Show ₹999 Trust Card, Invoice &amp; Refund Guarantee
                      </strong>
                      <span className="text-[11px] text-slate-600 dark:text-slate-400 block">
                        Shown cleanly above the ₹{feeAmt} payment QR with live 4-step refund timeline &amp; printable invoice PDF.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const nextVal = !(config.showDocFeeTrustCard !== false);
                        const next = { ...config, showDocFeeTrustCard: nextVal };
                        setConfig(next);
                        saveAppConfig(next);
                        flashNotice(`₹${feeAmt} Trust Card & Invoice: ${nextVal ? 'ON' : 'OFF'}`);
                      }}
                      className={`px-3 py-1.5 rounded-lg font-black text-[11px] shrink-0 transition-colors ${
                        config.showDocFeeTrustCard !== false
                          ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {config.showDocFeeTrustCard !== false ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                    <div className="sm:col-span-2">
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Trust Card Heading
                      </label>
                      <input
                        type="text"
                        value={config.docFeeTrustHeading ?? `Why This ₹${feeAmt} Fee? · Official Invoice & Refund Guarantee`}
                        onChange={(e) => setConfig({ ...config, docFeeTrustHeading: e.target.value })}
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        GST % Included (0–28%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={28}
                        value={config.docFeeGstPercent ?? 18}
                        onChange={(e) => {
                          const raw = Number(e.target.value);
                          setConfig({
                            ...config,
                            docFeeGstPercent: Number.isFinite(raw) ? Math.max(0, Math.min(28, raw)) : 18,
                          });
                        }}
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Refund Timeline (SLA)
                      </label>
                      <input
                        type="text"
                        value={config.docFeeRefundSlaText ?? '3–5 business days'}
                        onChange={(e) => setConfig({ ...config, docFeeRefundSlaText: e.target.value })}
                        placeholder="e.g. 3–5 business days"
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Fee Purpose Explanation (What ₹{feeAmt} covers)
                      </label>
                      <input
                        type="text"
                        value={
                          config.docFeePurposeNote ??
                          'Covers digital loan agreement documentation, e-stamp execution, and legal file preparation against an official invoice.'
                        }
                        onChange={(e) => setConfig({ ...config, docFeePurposeNote: e.target.value })}
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Written Refund Guarantee Policy
                      </label>
                      <textarea
                        rows={2}
                        value={
                          config.docFeeRefundPolicyText ??
                          '100% refundable after loan disbursal (or if cancelled before final execution). Raise a refund request directly from Profile -> Refundable Deposit Balance and track live status with bank UTR.'
                        }
                        onChange={(e) => setConfig({ ...config, docFeeRefundPolicyText: e.target.value })}
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Company CIN (Optional)
                      </label>
                      <input
                        type="text"
                        value={config.companyCinNumber || ''}
                        onChange={(e) => setConfig({ ...config, companyCinNumber: e.target.value.toUpperCase() })}
                        placeholder="Enter real registered CIN"
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Company GSTIN (Optional)
                      </label>
                      <input
                        type="text"
                        value={config.companyGstNumber || ''}
                        onChange={(e) => setConfig({ ...config, companyGstNumber: e.target.value.toUpperCase() })}
                        placeholder="Enter real registered GSTIN"
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Registered Office Address (Optional)
                      </label>
                      <input
                        type="text"
                        value={config.companyOfficeAddress || ''}
                        onChange={(e) => setConfig({ ...config, companyOfficeAddress: e.target.value })}
                        placeholder="Enter real office address"
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Support Phone (Optional)
                      </label>
                      <input
                        type="text"
                        value={config.companySupportPhone || ''}
                        onChange={(e) => setConfig({ ...config, companySupportPhone: e.target.value })}
                        placeholder="+91 ..."
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Support Email (Optional)
                      </label>
                      <input
                        type="email"
                        value={config.companySupportEmail || ''}
                        onChange={(e) => setConfig({ ...config, companySupportEmail: e.target.value })}
                        placeholder="support@yourcompany.com"
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        GRO Name (Optional)
                      </label>
                      <input
                        type="text"
                        value={config.companyGroName || ''}
                        onChange={(e) => setConfig({ ...config, companyGroName: e.target.value })}
                        placeholder="Grievance Officer Name"
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        GRO Phone / Email (Optional)
                      </label>
                      <input
                        type="text"
                        value={config.companyGroContact || ''}
                        onChange={(e) => setConfig({ ...config, companyGroContact: e.target.value })}
                        placeholder="gro@yourcompany.com"
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <span className="text-[10px] text-amber-800 dark:text-amber-300 block">
                    Enter only your real registered CIN/GST/GRO details — blank fields stay hidden automatically. Click &ldquo;Save All Changes&rdquo; below to publish live.
                  </span>
                </div>
              </div>

              {/* Live Customer Preview Plaque */}
              <div className="lg:col-span-4 bg-slate-950 text-white rounded-2xl p-4 border border-slate-800 space-y-3 text-center">
                <div className="flex items-center justify-between text-[10px] font-mono text-amber-400 uppercase tracking-wider">
                  <span>Live Client QR Preview</span>
                  <span className="font-bold">{formatINR(feeAmt)}</span>
                </div>
                <div className="w-40 h-40 mx-auto bg-white rounded-2xl p-2.5 flex items-center justify-center border-2 border-amber-400 overflow-hidden">
                  {config.companyPaymentQrImage ? (
                    <img
                      src={config.companyPaymentQrImage}
                      alt="Company Official Payment QR"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <svg viewBox="0 0 90 90" className="w-full h-full">
                      <rect x="0" y="0" width="90" height="90" fill="#ffffff" />
                      {qrCells.map((on, i) => {
                        if (!on) return null;
                        const x = (i % 9) * 10;
                        const y = Math.floor(i / 9) * 10;
                        return (
                          <rect
                            key={i}
                            x={x + 1}
                            y={y + 1}
                            width="8"
                            height="8"
                            rx="1.2"
                            fill="#0f172a"
                          />
                        );
                      })}
                    </svg>
                  )}
                </div>
                <div className="space-y-0.5 text-[11px]">
                  <strong className="text-white block">{upiName}</strong>
                  <span className="font-mono text-amber-300 block">{upiId}</span>
                  <span className="text-slate-400 text-[10px] block">{bankLabel}</span>
                </div>
              </div>
            </div>

            {/* Bulk QR Controls & Live Customer Payment Screenshot / UTR Queue */}
            {(() => {
              void clientsTick;
              const allApps = getApplications().filter(
                (a) => a.status !== 'rejected' && a.status !== 'disbursed'
              );
              const underReviewApps = allApps.filter(
                (a) => a.disbursalChecklist?.docFeeStatus === 'Under Verification'
              );
              const verifiedPaidApps = getApplications().filter(
                (a) => a.disbursalChecklist?.docFeeStatus === 'Verified Paid'
              );
              const approvedUnpaidApps = allApps.filter(
                (a) =>
                  a.status === 'approved' &&
                  a.disbursalChecklist?.docFeeStatus !== 'Verified Paid'
              );
              return (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <strong className="text-slate-900 dark:text-white">
                        Live ₹{feeAmt} Collection &amp; Verification Queue:
                      </strong>
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 font-bold text-[11px]">
                        {underReviewApps.length} Under Review
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[11px]">
                        {approvedUnpaidApps.length} Approved Unpaid
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold text-[11px]">
                        {verifiedPaidApps.length} Verified Paid
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleBulkDocFeeVisibility(true)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] inline-flex items-center gap-1"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        <span>Enable ₹{feeAmt} QR for All Approved Unpaid</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkDocFeeVisibility(false)}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-700 dark:text-slate-200 hover:text-rose-700 border border-slate-200 dark:border-slate-700 font-bold text-[11px] inline-flex items-center gap-1"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hide Unpaid Everywhere</span>
                      </button>
                    </div>
                  </div>

                  {underReviewApps.length === 0 ? (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      No ₹{feeAmt} payment UTR / screenshots awaiting verification right now. As soon as any client pays and uploads their screenshot or UTR, it appears right here for 1-click approval.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {underReviewApps.map((appItem) => {
                        const dc = appItem.disbursalChecklist!;
                        return (
                          <div
                            key={appItem.id}
                            className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/70 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {dc.docFeeReceiptDataUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewReceiptModal({
                                      url: dc.docFeeReceiptDataUrl!,
                                      title: `${appItem.customer.fullName} — ₹${dc.docFeeAmount || feeAmt} Payment Screenshot`,
                                      subtitle: `App #${appItem.id} · ${dc.docFeePaymentApp || 'UPI'} · UTR ${dc.docFeeUtr || 'Attached'}`,
                                    })
                                  }
                                  className="w-12 h-12 rounded-lg overflow-hidden border-2 border-amber-500 shrink-0 hover:opacity-90"
                                  title="Inspect Payment Screenshot"
                                >
                                  <img
                                    src={dc.docFeeReceiptDataUrl}
                                    alt="Payment Screenshot"
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                              ) : (
                                <div className="w-10 h-10 rounded-lg bg-amber-200/70 dark:bg-amber-900/50 text-amber-900 dark:text-amber-300 flex items-center justify-center shrink-0">
                                  <QrCode className="w-5 h-5" />
                                </div>
                              )}
                              <div className="min-w-0 space-y-0.5">
                                <strong className="text-slate-900 dark:text-white block truncate">
                                  {appItem.customer.fullName} ({appItem.customer.mobile})
                                </strong>
                                <span className="font-mono text-[10px] text-amber-900 dark:text-amber-200 block truncate">
                                  App #{appItem.id} · {dc.docFeePaymentApp || 'UPI'} · UTR: {dc.docFeeUtr || 'Screenshot'}
                                </span>
                                {dc.docFeePayerUpi && (
                                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                                    UPI: {dc.docFeePayerUpi}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleVerifyOrResetDocFeeInDesk(appItem.id, 'verify')}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Verify Paid ✓</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleVerifyOrResetDocFeeInDesk(appItem.id, 'reset')}
                                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 font-bold text-[11px]"
                              >
                                Re-submit
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        );
      })()}

      {previewReceiptModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewReceiptModal(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-lg w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <strong className="text-xs sm:text-sm font-black text-slate-900 dark:text-white block truncate">
                  {previewReceiptModal.title}
                </strong>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 block truncate">
                  {previewReceiptModal.subtitle}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewReceiptModal(null)}
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-950 flex items-center justify-center max-h-[75vh]">
              <img
                src={previewReceiptModal.url}
                alt={previewReceiptModal.title}
                className="max-h-[68vh] w-auto object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}

      {/* Section 1: Master Client Feature Visibility Matrix */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-200/80 dark:border-slate-800 shadow-xs p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <ToggleRight className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Master Client App Feature Controls (Live On / Off Switches)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Every button, banner, calculator, and profile drawer visible on the Client side can be toggled here in real time.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold text-[11px] self-start sm:self-auto">
            Instant Live Sync
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {clientFeatureToggles.map((item) => {
            const isOn = config[item.key] !== false;
            return (
              <div
                key={String(item.key)}
                className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                  isOn
                    ? 'bg-amber-50/40 dark:bg-amber-950/20 border-amber-200 dark:border-amber-700/50'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 opacity-75'
                }`}
              >
                <div className="min-w-0">
                  <strong className="text-slate-900 dark:text-white block truncate">{item.label}</strong>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block leading-snug mt-0.5">
                    {item.desc}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleQuickToggle(item.key, item.label)}
                  className={`px-3 py-1.5 rounded-lg font-bold text-[11px] shrink-0 transition-colors ${
                    isOn
                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600'
                  }`}
                >
                  {isOn ? 'ON' : 'OFF'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 2: Global Client App Banner, Rewards, UPI Text & Maintenance Pause */}
      <form
        onSubmit={handleSaveGeneral}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-200/80 dark:border-slate-800 shadow-xs p-5 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Client App Content, Cashback, Version &amp; Application Intake Lock
            </h3>
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 text-xs font-bold rounded-lg flex items-center gap-1.5 self-start sm:self-auto"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save App Settings</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">Welcome Headline</label>
            <input
              type="text"
              value={config.welcomeHeadline}
              onChange={(e) => setConfig({ ...config, welcomeHeadline: e.target.value })}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Udaan Pay UPI Cashback Text
            </label>
            <input
              type="text"
              value={config.upiCashbackText || 'Up to ₹750 Cashback*'}
              onChange={(e) => setConfig({ ...config, upiCashbackText: e.target.value })}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1 flex items-center gap-1">
              <Smartphone className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>Mobile App Version Label</span>
            </label>
            <input
              type="text"
              value={config.appVersionLabel || 'v2.5.0'}
              onChange={(e) => setConfig({ ...config, appVersionLabel: e.target.value })}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Refer &amp; Earn Bonus Amount (₹ per friend)
            </label>
            <div className="relative">
              <Gift className="w-4 h-4 text-amber-600 dark:text-amber-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="number"
                value={config.referralBonusAmount}
                onChange={(e) =>
                  setConfig({ ...config, referralBonusAmount: Number(e.target.value) || 0 })
                }
                className="w-full pl-9 pr-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              Default Welcome Reward Points
            </label>
            <input
              type="number"
              value={config.defaultRewardPoints ?? 250}
              onChange={(e) =>
                setConfig({ ...config, defaultRewardPoints: Number(e.target.value) || 0 })
              }
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex items-end">
            <label
              className={`w-full p-2.5 rounded-lg border flex items-center justify-between gap-2 cursor-pointer font-bold ${
                config.pauseNewApplications
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <span>Pause New Loan Applications</span>
              </span>
              <input
                type="checkbox"
                checked={!!config.pauseNewApplications}
                onChange={(e) =>
                  setConfig({ ...config, pauseNewApplications: e.target.checked })
                }
                className="w-4 h-4"
              />
            </label>
          </div>

          <div className="md:col-span-2 lg:col-span-3">
            <div className="flex items-center justify-between mb-1">
              <label className="text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1.5">
                <Megaphone className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                <span>Client App Announcement Banner</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={config.showBroadcastBanner}
                  onChange={(e) => setConfig({ ...config, showBroadcastBanner: e.target.checked })}
                  className="w-4 h-4"
                />
                <span>Visible to Mobile Clients</span>
              </label>
            </div>
            <input
              type="text"
              value={config.adminBroadcastBanner}
              onChange={(e) => setConfig({ ...config, adminBroadcastBanner: e.target.value })}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          {config.pauseNewApplications && (
            <div className="md:col-span-2 lg:col-span-3">
              <label className="text-rose-800 dark:text-rose-300 font-bold block mb-1">
                Maintenance / Intake Pause Message Shown to Clients
              </label>
              <input
                type="text"
                value={config.maintenanceNotice || ''}
                onChange={(e) => setConfig({ ...config, maintenanceNotice: e.target.value })}
                className="w-full p-2.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 rounded-lg text-rose-950 dark:text-rose-100"
              />
            </div>
          )}

          {/* Geo-Fencing & Negative Area Guard */}
          <div className="md:col-span-2 lg:col-span-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <div>
                  <strong className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white block">
                    Geo-Fencing, City Blacklist / Whitelist &amp; Foreign/VPN Guard
                  </strong>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Automatically blocks unserviceable pin/cities or foreign VPN applications &amp; records BLOCKED_ATTEMPT in Fraud Shield.
                  </span>
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 shrink-0">
                <input
                  type="checkbox"
                  checked={config.geoBlockForeignOrVpn !== false}
                  onChange={(e) =>
                    setConfig({ ...config, geoBlockForeignOrVpn: e.target.checked })
                  }
                  className="w-4 h-4"
                />
                <span>Block Foreign IP / Non-IST VPN</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  Geo-Fence Enforcement Mode
                </label>
                <select
                  value={config.geoFenceMode || 'allow_all'}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      geoFenceMode: e.target.value as AppAdminConfig['geoFenceMode'],
                    })
                  }
                  className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-semibold text-slate-900 dark:text-white"
                >
                  <option value="allow_all">Allow All Indian Cities (Monitor Only)</option>
                  <option value="blacklist_mode">Blacklist Mode (Block Negative Cities)</option>
                  <option value="whitelist_only">Whitelist Only (Only Listed Hub Cities)</option>
                </select>
              </div>

              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  Blacklisted / Negative Cities (comma-separated)
                </label>
                <input
                  type="text"
                  value={(config.geoBlockedCities || []).join(', ')}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      geoBlockedCities: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="e.g. Jamtara, Mewat, Nuh"
                  className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  Whitelisted Hub Cities (if Whitelist Only)
                </label>
                <input
                  type="text"
                  value={(config.geoAllowedCities || []).join(', ')}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      geoAllowedCities: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="Mumbai, Delhi, Pune, Bengaluru, Hyderabad"
                  className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div className="md:col-span-3">
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  Restricted States (Optional, comma-separated)
                </label>
                <input
                  type="text"
                  value={(config.geoBlockedStates || []).join(', ')}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      geoBlockedStates: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="Leave blank to allow all states, or e.g. Manipur, Mizoram"
                  className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* Section 3: Loan Products Catalog Control */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Loan Products Catalog Control (Visible inside Logged-in Client App)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Show/hide loan categories, change maximum amounts, subtext rates, or default lending partner routing.
          </p>
        </div>

        <div className="space-y-3">
          {config.loanProducts.map((prod) => (
            <div
              key={prod.id}
              className={`p-4 rounded-xl border transition-all grid grid-cols-1 lg:grid-cols-12 gap-3 items-center text-xs ${
                prod.isEnabled
                  ? 'bg-amber-50/30 dark:bg-amber-950/20 border-amber-200 dark:border-amber-700/50'
                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 opacity-70'
              }`}
            >
              <div className="lg:col-span-3">
                <span className="text-[10px] font-mono text-slate-400 uppercase block">
                  {prod.loanType}
                </span>
                <input
                  type="text"
                  value={prod.title}
                  onChange={(e) => handleProductChange(prod.id, 'title', e.target.value)}
                  className="w-full mt-0.5 p-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div className="lg:col-span-2">
                <span className="text-[10px] text-slate-400 block">Badge / Tag</span>
                <input
                  type="text"
                  value={prod.highlightTag}
                  onChange={(e) => handleProductChange(prod.id, 'highlightTag', e.target.value)}
                  className="w-full mt-0.5 p-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                />
              </div>

              <div className="lg:col-span-2">
                <span className="text-[10px] text-slate-400 block">Max Display Limit</span>
                <input
                  type="text"
                  value={prod.maxAmountDisplay}
                  onChange={(e) =>
                    handleProductChange(prod.id, 'maxAmountDisplay', e.target.value)
                  }
                  className="w-full mt-0.5 p-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded font-mono font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div className="lg:col-span-2">
                <span className="text-[10px] text-slate-400 block">Tenure / Rate Line</span>
                <input
                  type="text"
                  value={prod.tenureOrRateSubtext}
                  onChange={(e) =>
                    handleProductChange(prod.id, 'tenureOrRateSubtext', e.target.value)
                  }
                  className="w-full mt-0.5 p-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                />
              </div>

              <div className="lg:col-span-2">
                <span className="text-[10px] text-slate-400 block">Default Partner</span>
                <select
                  value={prod.defaultPartner}
                  onChange={(e) =>
                    handleProductChange(
                      prod.id,
                      'defaultPartner',
                      e.target.value as LendingPartnerName | 'Best Match'
                    )
                  }
                  className="w-full mt-0.5 p-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                >
                  <option value="Aditya Birla Capital">Aditya Birla Capital</option>
                  <option value="Axis Bank">Axis Bank</option>
                  <option value="Bajaj Finserv">Bajaj Finserv</option>
                  <option value="Piramal Finance">Piramal Finance</option>
                  <option value="Muthoot Finance">Muthoot Finance</option>
                  <option value="Si Creva Capital">Si Creva Capital</option>
                  <option value="Home Credit">Home Credit</option>
                  <option value="TVS Credit">TVS Credit</option>
                  <option value="Best Match">Best Match</option>
                </select>
              </div>

              <div className="lg:col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => handleProductChange(prod.id, 'isEnabled', !prod.isEnabled)}
                  className={`px-3 py-2 rounded-lg font-bold flex items-center gap-1 transition-colors ${
                    prod.isEnabled
                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600'
                  }`}
                >
                  {prod.isEnabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>{prod.isEnabled ? 'On' : 'Off'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Section 4: Targeted Bulk Notification & Campaign Broadcast Desk */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Targeted Bulk Notification &amp; Campaign Broadcast</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Send segmented in-app alerts, optional Home Banner notices &amp; background device push notifications directly to selected borrower cohorts.
            </p>
          </div>
          <span className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-300 font-mono text-xs font-black self-start sm:self-auto">
            {targetedRecipients.length} Recipient{targetedRecipients.length === 1 ? '' : 's'} Matched
          </span>
        </div>

        <form onSubmit={handleDispatchBulkCampaign} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="text-slate-600 dark:text-slate-300 font-semibold block mb-1">
                Target Borrower Segment
              </label>
              <select
                value={campaignSegment}
                onChange={(e) =>
                  setCampaignSegment(e.target.value as AdminBulkCampaignRecord['segment'])
                }
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-white"
              >
                <option value="all">All Registered Clients</option>
                <option value="new_24h">New Registrations (Last 24h)</option>
                <option value="no_loan">Registered · No Loan Applied Yet</option>
                <option value="kyc_pending">KYC / Bank PDF / Selfie Pending</option>
                <option value="low_cibil">500–620 Inclusion CIBIL Band</option>
                <option value="approved_disbursed">Approved &amp; Disbursed Borrowers</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="text-slate-600 dark:text-slate-300 font-semibold block mb-1">
                Notification Headline
              </label>
              <input
                type="text"
                value={campaignTitle}
                onChange={(e) => setCampaignTitle(e.target.value)}
                placeholder="e.g. Zero Processing Fee Weekend Offer — Apply Today"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="text-slate-600 dark:text-slate-300 font-semibold block mb-1">
              Campaign Message Body
            </label>
            <textarea
              rows={2}
              value={campaignMessage}
              onChange={(e) => setCampaignMessage(e.target.value)}
              placeholder="Write clear, formal borrower communication..."
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-semibold">
                <input
                  type="checkbox"
                  checked={triggerDevicePush}
                  onChange={(e) => setTriggerDevicePush(e.target.checked)}
                  className="rounded border-slate-300 text-amber-500"
                />
                <span>Trigger Background Device Push Alert</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-semibold">
                <input
                  type="checkbox"
                  checked={alsoUpdateBanner}
                  onChange={(e) => setAlsoUpdateBanner(e.target.checked)}
                  className="rounded border-slate-300 text-amber-500"
                />
                <span>Also Update Top Home Announcement Banner</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={targetedRecipients.length === 0}
              className="min-h-[40px] px-4 py-2 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 disabled:opacity-50 text-amber-400 dark:text-slate-950 font-black rounded-xl inline-flex items-center justify-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Dispatch to {targetedRecipients.length} Clients</span>
            </button>
          </div>
        </form>

        {(config.bulkCampaignHistory || []).length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
              Recent Campaign Dispatch Log
            </span>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {(config.bulkCampaignHistory || []).map((rec) => (
                <div
                  key={rec.id}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                >
                  <div className="min-w-0">
                    <strong className="text-slate-900 dark:text-white block truncate">
                      {rec.title}
                    </strong>
                    <span className="text-slate-500 dark:text-slate-400 block truncate">
                      Segment: {rec.segmentLabel || rec.segment} · {rec.message}
                    </span>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <span className="text-emerald-700 dark:text-emerald-400 font-bold block">
                      {rec.sentCount} Recipients
                    </span>
                    <span className="text-[10px] text-slate-400">{formatDate(rec.sentAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
