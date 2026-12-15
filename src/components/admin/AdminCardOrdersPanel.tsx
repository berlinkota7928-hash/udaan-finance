import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  ExternalLink,
  IndianRupee,
  MapPin,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type {
  ApplicationStatus,
  CardApprovalStage,
  CreditCardOrderDetails,
  LoanApplication,
} from '../../types/loan';
import { addClientNotification, updateApplication } from '../../utils/storage';
import { formatDate, formatINR } from '../../utils/formatters';

interface AdminCardOrdersPanelProps {
  applications: LoanApplication[];
  onRefresh: () => void;
  onOpenApplication: (app: LoanApplication) => void;
}

const STAGES_ORDER: CardApprovalStage[] = [
  'Apply',
  'Under Process',
  'Document Verification',
  'Approved',
];

function resolveStage(app: LoanApplication): CardApprovalStage {
  const co = app.disbursalChecklist?.cardOrder;
  if (co?.cardApprovalStage && STAGES_ORDER.includes(co.cardApprovalStage)) {
    return co.cardApprovalStage;
  }
  if (app.status === 'approved' || app.status === 'disbursed') return 'Approved';
  if (app.status === 'docs_verified') return 'Document Verification';
  if (app.status === 'underwriting' || app.status === 'sent_to_partner') return 'Under Process';
  return 'Apply';
}

function stageToAppStatus(stage: CardApprovalStage): ApplicationStatus {
  if (stage === 'Under Process') return 'underwriting';
  if (stage === 'Document Verification') return 'docs_verified';
  if (stage === 'Approved') return 'approved';
  return 'submitted';
}

export const AdminCardOrdersPanel: React.FC<AdminCardOrdersPanelProps> = ({
  applications,
  onRefresh,
  onOpenApplication,
}) => {
  const [filterMode, setFilterMode] = useState<
    'all' | 'apply_pending' | 'in_review' | 'approved_limit' | 'paid_dispatch'
  >('all');
  const [limitDrafts, setLimitDrafts] = useState<Record<string, string>>({});
  const [stageRemarkDrafts, setStageRemarkDrafts] = useState<Record<string, string>>({});
  const [awbDrafts, setAwbDrafts] = useState<Record<string, { courier: string; awb: string }>>({});
  const [remarkDrafts, setRemarkDrafts] = useState<Record<string, string>>({});
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const cardOrders = useMemo(() => {
    return applications
      .filter(
        (a) =>
          a.loanRequest?.loanType === 'Credit Card' ||
          Boolean(a.disbursalChecklist?.cardOrder?.isCreditCardOrder)
      )
      .sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt).getTime() -
          new Date(a.updatedAt || a.createdAt).getTime()
      );
  }, [applications]);

  const filteredOrders = useMemo(() => {
    return cardOrders.filter((app) => {
      const co = app.disbursalChecklist?.cardOrder;
      const stage = resolveStage(app);
      if (filterMode === 'apply_pending') {
        return stage === 'Apply';
      }
      if (filterMode === 'in_review') {
        return stage === 'Under Process' || stage === 'Document Verification';
      }
      if (filterMode === 'approved_limit') {
        return stage === 'Approved';
      }
      if (filterMode === 'paid_dispatch') {
        return (
          co?.feeStatus === 'Under Verification' ||
          co?.feeStatus === 'Verified Paid' ||
          co?.fulfillmentStatus === 'Card Embossed & Dispatched' ||
          co?.fulfillmentStatus === 'Delivered & PIN Active'
        );
      }
      return true;
    });
  }, [cardOrders, filterMode]);

  const totalCollectedFee = useMemo(() => {
    return cardOrders.reduce((sum, a) => {
      const co = a.disbursalChecklist?.cardOrder;
      return co?.feeStatus === 'Verified Paid' ? sum + (co.deliveryFeeAmount || 499) : sum;
    }, 0);
  }, [cardOrders]);

  const flash = (msg: string) => {
    setErrorBanner(null);
    setNotice(msg);
    setTimeout(() => setNotice(null), 5000);
  };

  const flashError = (msg: string) => {
    setNotice(null);
    setErrorBanner(msg);
    setTimeout(() => setErrorBanner(null), 5000);
  };

  const buildFallbackCardOrder = (app: LoanApplication): CreditCardOrderDetails => ({
    isCreditCardOrder: true,
    cardBrandName: 'Udaan Platinum Visa Card',
    cardApprovalStage: resolveStage(app),
    approvedCardLimit: app.loanRequest?.requestedAmount || 0,
    nameOnCard: app.customer.fullName,
    dob: app.customer.dob || '1996-01-01',
    panNumber: app.customer.panNumber || '',
    mobile: app.customer.mobile,
    email: app.customer.email,
    city: app.customer.city,
    employmentType: app.financials?.employmentType,
    monthlyIncome: app.financials?.monthlyInHandIncome,
    deliveryAddress: {
      line1: app.customer.currentAddress || '',
      city: app.customer.city,
      state: app.customer.state || '',
      pincode: app.customer.pincode || '',
      mobile: app.customer.mobile,
    },
    deliveryFeeAmount: 499,
    feeStatus: 'Pending Payment',
    fulfillmentStatus: 'Order Placed',
  });

  const handleSetCardStageAndLimit = (app: LoanApplication, targetStage: CardApprovalStage) => {
    const existingCo = app.disbursalChecklist?.cardOrder || buildFallbackCardOrder(app);
    const rawDraft =
      limitDrafts[app.id] !== undefined
        ? limitDrafts[app.id]
        : existingCo.approvedCardLimit > 0
        ? String(existingCo.approvedCardLimit)
        : '';
    const parsedLimit = Math.max(0, Number(rawDraft.replace(/[^\d]/g, '')) || 0);
    const remarkText =
      stageRemarkDrafts[app.id] !== undefined
        ? stageRemarkDrafts[app.id].trim()
        : existingCo.cardAdminRemark || '';

    if (targetStage === 'Approved' && parsedLimit <= 0) {
      flashError(
        `Please type a valid Credit Limit (e.g. 150000) for ${app.customer.fullName} before clicking Approve & Show Limit.`
      );
      return;
    }

    const finalLimit =
      targetStage === 'Approved'
        ? parsedLimit
        : parsedLimit > 0
        ? parsedLimit
        : existingCo.approvedCardLimit || 0;
    const nowIso = new Date().toISOString();
    const mappedStatus = stageToAppStatus(targetStage);

    const nextCo: CreditCardOrderDetails = {
      ...existingCo,
      cardApprovalStage: targetStage,
      approvedCardLimit: finalLimit,
      ...(remarkText ? { cardAdminRemark: remarkText } : { cardAdminRemark: undefined }),
    };

    const updated = updateApplication(app.id, {
      status: mappedStatus,
      loanRequest: {
        ...app.loanRequest,
        requestedAmount: targetStage === 'Approved' ? finalLimit : app.loanRequest.requestedAmount,
      },
      disbursalChecklist: {
        pennyDropVerified: Boolean(app.disbursalChecklist?.pennyDropVerified),
        eMandateStatus: app.disbursalChecklist?.eMandateStatus || 'Not Started',
        ...(app.disbursalChecklist || {}),
        cardOrder: nextCo,
      },
      timeline: [
        ...(app.timeline || []),
        {
          id: `TL-${Date.now()}`,
          timestamp: nowIso,
          title:
            targetStage === 'Approved'
              ? `Credit Card Approved · Limit ${formatINR(finalLimit)}`
              : `Credit Card Stage Updated -> ${targetStage}`,
          description:
            targetStage === 'Approved'
              ? `Admin approved Udaan Card with credit limit ${formatINR(finalLimit)}.${remarkText ? ` Note: ${remarkText}` : ''}`
              : `Application moved to "${targetStage}".${remarkText ? ` Note: ${remarkText}` : ''}`,
          actor: 'Udaan Card Admin Desk',
          stage: mappedStatus,
          isClientVisible: true,
        },
      ],
    });

    if (updated && targetStage === 'Approved') {
      addClientNotification({
        id: `NTF-CARD-APP-${Date.now()}`,
        applicationId: app.id,
        clientName: app.customer.fullName,
        clientEmail: app.customer.email,
        clientPhone: app.customer.mobile,
        partnerName: app.assignedPartner === 'Unassigned' ? 'Udaan Finance Desk' : app.assignedPartner,
        title: `Udaan Card Approved! Limit: ${formatINR(finalLimit)}`,
        message: `Congratulations ${app.customer.fullName}! Your ${existingCo.cardBrandName} is Approved with a Credit Limit of ${formatINR(finalLimit)}. Open Credit Limit in the app to order your physical card.`,
        emailSubject: `Udaan Credit Card Approved (${formatINR(finalLimit)}) — ${app.id}`,
        emailHighlights: [
          `Stage: Approved (4 / 4)`,
          `Approved Credit Limit: ${formatINR(finalLimit)}`,
          `PAN: ${existingCo.panNumber}`,
        ],
        channel: 'Portal + Official Email + SMS',
        stage: 'approved',
        createdAt: nowIso,
        isRead: false,
        sentBy: 'Udaan Card Operations',
        hasPdfAttachment: false,
      });
    }

    onRefresh();
    flash(
      targetStage === 'Approved'
        ? `Approved ${app.customer.fullName} with Credit Limit ${formatINR(finalLimit)}!`
        : `Updated ${app.customer.fullName} (${app.id}) to stage "${targetStage}".`
    );
  };

  const handleVerifyFeeAndActivate = (app: LoanApplication) => {
    const existingCo = app.disbursalChecklist?.cardOrder || buildFallbackCardOrder(app);
    const nowIso = new Date().toISOString();
    const last4 = existingCo.virtualCardLast4 || String(Math.floor(1000 + Math.random() * 8999));
    const expiry = existingCo.virtualCardExpiry || '08/30';

    const nextCo: CreditCardOrderDetails = {
      ...existingCo,
      cardApprovalStage: 'Approved',
      feeStatus: 'Verified Paid',
      feeVerifiedAt: nowIso,
      feeAdminRemark: undefined,
      fulfillmentStatus:
        existingCo.fulfillmentStatus === 'Order Placed'
          ? 'Payment Verified · Virtual Card Active'
          : existingCo.fulfillmentStatus,
      virtualCardLast4: last4,
      virtualCardExpiry: expiry,
    };

    const updated = updateApplication(app.id, {
      status: 'approved',
      disbursalChecklist: {
        pennyDropVerified: Boolean(app.disbursalChecklist?.pennyDropVerified),
        eMandateStatus: app.disbursalChecklist?.eMandateStatus || 'Not Started',
        ...(app.disbursalChecklist || {}),
        cardOrder: nextCo,
      },
      timeline: [
        ...(app.timeline || []),
        {
          id: `TL-${Date.now()}`,
          timestamp: nowIso,
          title: `₹${nextCo.deliveryFeeAmount} Card Delivery Fee Verified · Virtual Card Unlocked`,
          description: `Virtual card •••• ${last4} activated with limit ${formatINR(nextCo.approvedCardLimit)}. Physical card queued for dispatch.`,
          actor: 'Udaan Card Desk (Admin)',
          stage: 'approved',
          isClientVisible: true,
        },
      ],
    });

    if (updated) {
      addClientNotification({
        id: `NTF-CARD-${Date.now()}`,
        applicationId: app.id,
        clientName: app.customer.fullName,
        clientEmail: app.customer.email,
        clientPhone: app.customer.mobile,
        partnerName: app.assignedPartner === 'Unassigned' ? 'Udaan Finance Desk' : app.assignedPartner,
        title: `Udaan Card Activated · Virtual Card •••• ${last4} Ready!`,
        message: `Your ₹${nextCo.deliveryFeeAmount} card delivery payment (UTR: ${nextCo.feeUtr || 'Confirmed'}) is verified. Your ${formatINR(nextCo.approvedCardLimit)} Udaan Virtual Card is active now and your physical kit will be dispatched shortly.`,
        emailSubject: `Udaan Credit Card Activated — Order ${app.id}`,
        emailHighlights: [
          `Card Limit: ${formatINR(nextCo.approvedCardLimit)}`,
          `Virtual Card Last 4: •••• ${last4} (Exp ${expiry})`,
          `Delivery Address: ${nextCo.deliveryAddress.city} (${nextCo.deliveryAddress.pincode})`,
        ],
        channel: 'Portal + Official Email + SMS',
        stage: 'approved',
        createdAt: nowIso,
        isRead: false,
        sentBy: 'Udaan Card Operations',
        hasPdfAttachment: false,
      });
    }

    onRefresh();
    flash(`Verified ₹${nextCo.deliveryFeeAmount} & activated Virtual Card •••• ${last4} for ${app.customer.fullName}!`);
  };

  const handleDispatchCard = (app: LoanApplication) => {
    const existingCo = app.disbursalChecklist?.cardOrder || buildFallbackCardOrder(app);
    const draft = awbDrafts[app.id] || { courier: 'BlueDart Express', awb: '' };
    const awb = draft.awb.trim() || `BD${Date.now().toString().slice(-8)}`;
    const courier = draft.courier.trim() || 'BlueDart Express';
    const nowIso = new Date().toISOString();

    const nextCo: CreditCardOrderDetails = {
      ...existingCo,
      cardApprovalStage: 'Approved',
      feeStatus: 'Verified Paid',
      feeVerifiedAt: existingCo.feeVerifiedAt || nowIso,
      fulfillmentStatus: 'Card Embossed & Dispatched',
      courierPartner: courier,
      courierAwb: awb,
      dispatchedAt: nowIso,
      virtualCardLast4: existingCo.virtualCardLast4 || String(Math.floor(1000 + Math.random() * 8999)),
      virtualCardExpiry: existingCo.virtualCardExpiry || '08/30',
    };

    updateApplication(app.id, {
      status: 'approved',
      disbursalChecklist: {
        pennyDropVerified: Boolean(app.disbursalChecklist?.pennyDropVerified),
        eMandateStatus: app.disbursalChecklist?.eMandateStatus || 'Not Started',
        ...(app.disbursalChecklist || {}),
        cardOrder: nextCo,
      },
      timeline: [
        ...(app.timeline || []),
        {
          id: `TL-${Date.now()}`,
          timestamp: nowIso,
          title: `Physical Udaan Card Dispatched via ${courier}`,
          description: `Courier AWB Tracking: ${awb} to ${nextCo.deliveryAddress.city} (${nextCo.deliveryAddress.pincode}).`,
          actor: 'Udaan Dispatch Center',
          stage: 'approved',
          isClientVisible: true,
        },
      ],
    });

    onRefresh();
    flash(`Marked Dispatched (${courier} · AWB ${awb}) for ${app.customer.fullName}!`);
  };

  const handleMarkDelivered = (app: LoanApplication) => {
    const existingCo = app.disbursalChecklist?.cardOrder || buildFallbackCardOrder(app);
    const nowIso = new Date().toISOString();

    updateApplication(app.id, {
      status: 'disbursed',
      disbursalChecklist: {
        pennyDropVerified: Boolean(app.disbursalChecklist?.pennyDropVerified),
        eMandateStatus: app.disbursalChecklist?.eMandateStatus || 'Not Started',
        ...(app.disbursalChecklist || {}),
        cardOrder: {
          ...existingCo,
          cardApprovalStage: 'Approved',
          feeStatus: 'Verified Paid',
          fulfillmentStatus: 'Delivered & PIN Active',
          deliveredAt: nowIso,
        },
      },
      timeline: [
        ...(app.timeline || []),
        {
          id: `TL-${Date.now()}`,
          timestamp: nowIso,
          title: 'Physical Udaan Card Delivered & Activated',
          description: `Customer received physical card kit in ${existingCo.deliveryAddress.city}.`,
          actor: 'Courier Delivery Sync',
          stage: 'disbursed',
          isClientVisible: true,
        },
      ],
    });

    onRefresh();
    flash(`Marked Delivered for ${app.customer.fullName}!`);
  };

  const handleRequestReupload = (app: LoanApplication) => {
    const existingCo = app.disbursalChecklist?.cardOrder || buildFallbackCardOrder(app);
    const remark =
      remarkDrafts[app.id]?.trim() ||
      `Submitted UTR (${existingCo.feeUtr || 'missing'}) could not be matched. Please pay ₹${existingCo.deliveryFeeAmount} on official QR and re-submit valid 12-digit UTR.`;
    const nowIso = new Date().toISOString();

    updateApplication(app.id, {
      disbursalChecklist: {
        pennyDropVerified: Boolean(app.disbursalChecklist?.pennyDropVerified),
        eMandateStatus: app.disbursalChecklist?.eMandateStatus || 'Not Started',
        ...(app.disbursalChecklist || {}),
        cardOrder: {
          ...existingCo,
          feeStatus: 'Re-upload Requested',
          feeAdminRemark: remark,
        },
      },
      timeline: [
        ...(app.timeline || []),
        {
          id: `TL-${Date.now()}`,
          timestamp: nowIso,
          title: `₹${existingCo.deliveryFeeAmount} Card Payment Re-verification Requested`,
          description: remark,
          actor: 'Udaan Accounts Desk',
          stage: app.status,
          isClientVisible: true,
        },
      ],
    });

    onRefresh();
    flash(`Requested fresh UTR / payment proof from ${app.customer.fullName}.`);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-extrabold text-lime-700 dark:text-lime-400">
            <CreditCard className="w-4 h-4" />
            <span>UDAAN CREDIT CARD APPROVALS, LIMITS &amp; ₹499 DELIVERY DESK</span>
          </div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Credit Card Requests ({cardOrders.length}) · Verified Fee Collected: {formatINR(totalCollectedFee)}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Review submitted applicant details, move across Apply → Under Process → Document Verification → Approved, type exact Credit Limit (₹), and manage ₹499 card dispatch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: `All (${cardOrders.length})` },
              {
                id: 'apply_pending',
                label: `1. Apply (${cardOrders.filter((a) => resolveStage(a) === 'Apply').length})`,
              },
              {
                id: 'in_review',
                label: `2-3. Process & Docs (${
                  cardOrders.filter((a) => {
                    const st = resolveStage(a);
                    return st === 'Under Process' || st === 'Document Verification';
                  }).length
                })`,
              },
              {
                id: 'approved_limit',
                label: `4. Approved (${cardOrders.filter((a) => resolveStage(a) === 'Approved').length})`,
              },
              {
                id: 'paid_dispatch',
                label: '₹499 Orders / Dispatch',
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                filterMode === tab.id
                  ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
          <button
            type="button"
            onClick={onRefresh}
            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-xs font-bold text-emerald-900 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {errorBanner && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 text-xs font-bold text-rose-900 dark:text-rose-200">
          {errorBanner}
        </div>
      )}

      {filteredOrders.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
          <CreditCard className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
            No Credit Card requests in this view yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            When a customer submits their details in Check Credit Limit, their full profile appears here so you can progress stages and assign their exact Credit Limit.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredOrders.map((app) => {
            const co = app.disbursalChecklist?.cardOrder || buildFallbackCardOrder(app);
            const currentStage = resolveStage(app);
            const limitDraftValue =
              limitDrafts[app.id] !== undefined
                ? limitDrafts[app.id]
                : co.approvedCardLimit > 0
                ? String(co.approvedCardLimit)
                : '';
            const stageRemarkValue =
              stageRemarkDrafts[app.id] !== undefined
                ? stageRemarkDrafts[app.id]
                : co.cardAdminRemark || '';
            const draft = awbDrafts[app.id] || {
              courier: co.courierPartner || 'BlueDart Express',
              awb: co.courierAwb || '',
            };
            const hasPhysicalOrderStarted = Boolean(
              co.feeUtr || co.deliveryAddress?.line1 || co.feeStatus === 'Verified Paid'
            );

            return (
              <div
                key={app.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4"
              >
                {/* Header Summary */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-black text-slate-900 dark:text-white">
                        {app.id}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-extrabold text-emerald-700 dark:text-lime-400">
                        Stage: {currentStage}
                      </span>
                      {hasPhysicalOrderStarted && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="font-semibold text-amber-700 dark:text-amber-300">
                            {co.fulfillmentStatus}
                          </span>
                        </>
                      )}
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {formatDate(app.createdAt)}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      {co.nameOnCard || app.customer.fullName} ·{' '}
                      {co.approvedCardLimit > 0
                        ? `Approved Limit: ${formatINR(co.approvedCardLimit)}`
                        : 'Limit Not Assigned Yet'}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-3 py-1 rounded-lg text-xs font-extrabold border ${
                        currentStage === 'Approved'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700'
                          : 'bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-700'
                      }`}
                    >
                      Stage {STAGES_ORDER.indexOf(currentStage) + 1} / 4: {currentStage}
                    </span>

                    <button
                      type="button"
                      onClick={() => onOpenApplication(app)}
                      className="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open File</span>
                    </button>
                  </div>
                </div>

                {/* Submitted Customer Profile Details (Always visible to Admin) */}
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-2 text-xs">
                  <div className="flex items-center gap-1.5 font-extrabold text-slate-900 dark:text-white">
                    <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Customer Submitted Details</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    <div>
                      <span className="text-[10px] uppercase text-slate-500 block">Full Name</span>
                      <strong className="text-slate-900 dark:text-white">
                        {co.nameOnCard || app.customer.fullName}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-slate-500 block">DOB</span>
                      <strong className="font-mono text-slate-900 dark:text-white">
                        {co.dob || app.customer.dob}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-slate-500 block">PAN Number</span>
                      <strong className="font-mono uppercase text-slate-900 dark:text-white">
                        {co.panNumber || app.customer.panNumber}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-slate-500 block">Mobile</span>
                      <strong className="font-mono text-slate-900 dark:text-white">
                        +91 {co.mobile || co.deliveryAddress?.mobile || app.customer.mobile}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-slate-500 block">City</span>
                      <strong className="text-slate-900 dark:text-white">
                        {co.city || co.deliveryAddress?.city || app.customer.city}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-slate-500 block">Income &amp; Work</span>
                      <strong className="font-mono text-slate-900 dark:text-white">
                        {formatINR(co.monthlyIncome || app.financials?.monthlyInHandIncome || 0)}/mo ·{' '}
                        {co.employmentType || app.financials?.employmentType || 'Salaried'}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* ADMIN STAGE & EXACT CREDIT LIMIT CONTROL */}
                <div className="rounded-xl border border-lime-500/40 bg-lime-50/40 dark:bg-slate-800/40 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <strong className="text-slate-900 dark:text-white flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      <span>Admin Credit Limit &amp; 4-Stage Approval Control</span>
                    </strong>
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      Customer only sees: Apply → Under Process → Document Verification → Approved
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label
                        htmlFor={`limit-input-${app.id}`}
                        className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1"
                      >
                        Set Approved Credit Limit (₹) *
                      </label>
                      <div className="relative">
                        <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          id={`limit-input-${app.id}`}
                          type="text"
                          inputMode="numeric"
                          value={limitDraftValue}
                          onChange={(e) =>
                            setLimitDrafts((prev) => ({
                              ...prev,
                              [app.id]: e.target.value.replace(/\D/g, '').slice(0, 8),
                            }))
                          }
                          placeholder="e.g. 150000"
                          className="w-full min-h-[40px] pl-8 pr-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono font-extrabold text-sm text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor={`remark-input-${app.id}`}
                        className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1"
                      >
                        Message Shown to Customer (Optional)
                      </label>
                      <input
                        id={`remark-input-${app.id}`}
                        type="text"
                        value={stageRemarkValue}
                        onChange={(e) =>
                          setStageRemarkDrafts((prev) => ({
                            ...prev,
                            [app.id]: e.target.value,
                          }))
                        }
                        placeholder="e.g. PAN verified, credit limit ready for card dispatch"
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  {/* 4 Exact Stage Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSetCardStageAndLimit(app, 'Apply')}
                      className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-colors ${
                        currentStage === 'Apply'
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      1. Apply
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetCardStageAndLimit(app, 'Under Process')}
                      className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-colors ${
                        currentStage === 'Under Process'
                          ? 'bg-sky-700 text-white border-sky-700'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-sky-50'
                      }`}
                    >
                      2. Under Process
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetCardStageAndLimit(app, 'Document Verification')}
                      className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-colors ${
                        currentStage === 'Document Verification'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-amber-50'
                      }`}
                    >
                      3. Document Verification
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetCardStageAndLimit(app, 'Approved')}
                      className={`min-h-[38px] px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
                        currentStage === 'Approved'
                          ? 'bg-emerald-700 hover:bg-emerald-600 text-white shadow-sm'
                          : 'bg-[#94E218] hover:bg-[#85D40C] text-[#112B04] shadow-sm'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {currentStage === 'Approved'
                          ? '4. Update Approved Limit'
                          : '4. Approve & Show Limit'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Post-Approval ₹499 Physical Card Delivery & Fulfillment Section */}
                {(hasPhysicalOrderStarted || currentStage === 'Approved') && (
                  <div className="space-y-3 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <strong className="text-slate-900 dark:text-white">
                        Physical Card Delivery &amp; ₹{co.deliveryFeeAmount} Fee Fulfillment
                      </strong>
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold border ${
                          co.feeStatus === 'Verified Paid'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700'
                            : co.feeStatus === 'Re-upload Requested'
                            ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-700'
                            : 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-700'
                        }`}
                      >
                        ₹{co.deliveryFeeAmount} Fee: {co.feeStatus}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                      {/* Column 1: Delivery Address */}
                      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-1.5">
                        <strong className="text-slate-900 dark:text-white flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Delivery Address</span>
                        </strong>
                        {co.deliveryAddress?.line1 ? (
                          <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                            {co.deliveryAddress.line1}
                            {co.deliveryAddress.landmark ? `, Near ${co.deliveryAddress.landmark}` : ''}
                            <br />
                            {co.deliveryAddress.city}, {co.deliveryAddress.state} -{' '}
                            <strong className="font-mono">{co.deliveryAddress.pincode}</strong>
                          </p>
                        ) : (
                          <p className="text-slate-500 italic">
                            Waiting for customer to submit delivery address &amp; ₹{co.deliveryFeeAmount} fee.
                          </p>
                        )}
                      </div>

                      {/* Column 2: Payment Proof */}
                      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-1.5">
                        <strong className="text-slate-900 dark:text-white">
                          ₹{co.deliveryFeeAmount} Payment Details
                        </strong>
                        <p className="text-slate-600 dark:text-slate-300">
                          UTR: <strong className="font-mono text-slate-900 dark:text-white">{co.feeUtr || 'Not entered'}</strong>
                        </p>
                        <p className="text-slate-600 dark:text-slate-300">
                          App: <strong>{co.feePaymentApp || 'UPI'}</strong>
                          {co.feePayerUpi ? ` · ${co.feePayerUpi}` : ''}
                        </p>
                        {co.feeReceiptDataUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewImg(co.feeReceiptDataUrl || null)}
                            className="text-emerald-700 dark:text-lime-400 font-bold underline"
                          >
                            View Payment Screenshot
                          </button>
                        )}
                      </div>

                      {/* Column 3: Courier Dispatch Controls */}
                      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-2">
                        <strong className="text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Truck className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Courier &amp; Virtual Card</span>
                        </strong>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            value={draft.courier}
                            onChange={(e) =>
                              setAwbDrafts((prev) => ({
                                ...prev,
                                [app.id]: { ...draft, courier: e.target.value },
                              }))
                            }
                            placeholder="BlueDart Express"
                            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px]"
                          />
                          <input
                            type="text"
                            value={draft.awb}
                            onChange={(e) =>
                              setAwbDrafts((prev) => ({
                                ...prev,
                                [app.id]: { ...draft, awb: e.target.value },
                              }))
                            }
                            placeholder="AWB Tracking No."
                            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px]"
                          />
                        </div>
                        {co.virtualCardLast4 && (
                          <p className="text-[11px] font-mono text-emerald-700 dark:text-lime-400 font-bold">
                            Virtual Card: •••• {co.virtualCardLast4} (Exp {co.virtualCardExpiry})
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Action Row for ₹499 Fee / Dispatch */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <input
                        type="text"
                        value={remarkDrafts[app.id] || ''}
                        onChange={(e) =>
                          setRemarkDrafts((prev) => ({ ...prev, [app.id]: e.target.value }))
                        }
                        placeholder="Optional UTR / dispatch remark"
                        className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                      />

                      <div className="flex flex-wrap items-center gap-2">
                        {co.feeStatus !== 'Verified Paid' && (
                          <button
                            type="button"
                            onClick={() => handleVerifyFeeAndActivate(app)}
                            className="min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Verify ₹{co.deliveryFeeAmount} &amp; Activate Card</span>
                          </button>
                        )}

                        {co.fulfillmentStatus !== 'Card Embossed & Dispatched' &&
                          co.fulfillmentStatus !== 'Delivered & PIN Active' && (
                            <button
                              type="button"
                              onClick={() => handleDispatchCard(app)}
                              className="min-h-[38px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-white dark:text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5"
                            >
                              <Truck className="w-3.5 h-3.5" />
                              <span>Dispatch Physical Card</span>
                            </button>
                          )}

                        {co.fulfillmentStatus === 'Card Embossed & Dispatched' && (
                          <button
                            type="button"
                            onClick={() => handleMarkDelivered(app)}
                            className="min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                          >
                            <PackageCheck className="w-3.5 h-3.5" />
                            <span>Mark Delivered</span>
                          </button>
                        )}

                        {co.feeStatus !== 'Verified Paid' && co.feeUtr && (
                          <button
                            type="button"
                            onClick={() => handleRequestReupload(app)}
                            className="min-h-[38px] px-3 py-2 rounded-xl border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Ask Valid UTR</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {previewImg && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreviewImg(null)}
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-3 max-w-md w-full space-y-2">
            <img
              src={previewImg}
              alt="Customer ₹499 Payment Proof"
              className="w-full max-h-[70vh] object-contain rounded-xl"
            />
            <button
              type="button"
              onClick={() => setPreviewImg(null)}
              className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
            >
              Close Preview
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
