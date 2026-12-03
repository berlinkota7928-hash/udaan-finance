import React, { useState, useEffect, useMemo } from 'react';
import {
  CallbackRequest,
  GrievanceTicket,
  LoanApplication,
  RegisteredClient,
} from '../../types/loan';
import {
  getApplications,
  getCallbackRequests,
  getGrievanceTickets,
  getRegisteredClients,
  updateApplication,
  updateCallbackRequest,
  updateGrievanceTicket,
  updateRegisteredClient,
} from '../../utils/storage';
import { formatDate, formatINR, formatINRShort, getStatusMeta } from '../../utils/formatters';
import {
  ADMIN_WHATSAPP_TEMPLATES,
  AdminWhatsAppTemplateId,
  buildAdminWhatsAppTemplateHref,
} from '../../utils/adminWhatsappTemplates';
import {
  AdminDocumentLightbox,
  LightboxBorrowerContext,
  LightboxDocumentInput,
} from './AdminDocumentLightbox';
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  Eye,
  FileText,
  Flame,
  Inbox,
  MessageCircle,
  Phone,
  PhoneCall,
  Shield,
  Ticket,
  UserPlus,
  Zap,
} from 'lucide-react';

interface AdminActionInboxPanelProps {
  onOpenApplication: (app: LoanApplication) => void;
  onInspectClient360: (clientId: string) => void;
}

type InboxFilter =
  | 'all'
  | 'hot'
  | 'callbacks'
  | 'docs_reviews'
  | 'tickets'
  | 'fresh_signups'
  | 'followups_due';

type PriorityKind = 'hot' | 'warm' | 'inclusion';

interface UnifiedInboxItem {
  id: string;
  kind: 'callback' | 'ticket' | 'doc_review' | 'fresh_signup';
  priority: PriorityKind;
  priorityScore: number;
  title: string;
  subtitle: string;
  clientName: string;
  phone: string;
  email?: string;
  amount?: number;
  cibil?: number;
  partner?: string;
  createdAt: string;
  followUpAt?: string;
  followUpNote?: string;
  isFollowUpDue: boolean;
  app?: LoanApplication;
  client?: RegisteredClient;
  callback?: CallbackRequest;
  ticket?: GrievanceTicket;
  previewableDoc?: LightboxDocumentInput;
  defaultTemplate: AdminWhatsAppTemplateId;
}

const normPhone = (raw?: string) => String(raw || '').replace(/\D/g, '').slice(-10);
const normEmail = (raw?: string) => String(raw || '').trim().toLowerCase();

function isDueTodayOrOverdue(iso?: string): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return false;
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  return t <= endOfToday.getTime();
}

export const AdminActionInboxPanel: React.FC<AdminActionInboxPanelProps> = ({
  onOpenApplication,
  onInspectClient360,
}) => {
  const [apps, setApps] = useState<LoanApplication[]>(() => getApplications());
  const [clients, setClients] = useState<RegisteredClient[]>(() => getRegisteredClients());
  const [callbacks, setCallbacks] = useState<CallbackRequest[]>(() => getCallbackRequests());
  const [tickets, setTickets] = useState<GrievanceTicket[]>(() => getGrievanceTickets());

  const [filter, setFilter] = useState<InboxFilter>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [openWaMenuId, setOpenWaMenuId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [lightboxItem, setLightboxItem] = useState<{
    doc: LightboxDocumentInput;
    app?: LoanApplication;
    client?: RegisteredClient;
  } | null>(null);

  const loadAll = () => {
    setApps(getApplications());
    setClients(getRegisteredClients());
    setCallbacks(getCallbackRequests());
    setTickets(getGrievanceTickets());
  };

  useEffect(() => {
    loadAll();
    window.addEventListener('vittriddhi_storage_update', loadAll);
    return () => window.removeEventListener('vittriddhi_storage_update', loadAll);
  }, []);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const findClient = (phone?: string, email?: string): RegisteredClient | undefined => {
    const p10 = normPhone(phone);
    const em = normEmail(email);
    return clients.find(
      (c) => (p10.length === 10 && normPhone(c.phone) === p10) || (Boolean(em) && normEmail(c.email) === em)
    );
  };

  const findLatestApp = (phone?: string, email?: string): LoanApplication | undefined => {
    const p10 = normPhone(phone);
    const em = normEmail(email);
    return apps.find(
      (a) =>
        (p10.length === 10 && normPhone(a.customer.mobile) === p10) ||
        (Boolean(em) && normEmail(a.customer.email) === em)
    );
  };

  const inboxItems = useMemo<UnifiedInboxItem[]>(() => {
    const items: UnifiedInboxItem[] = [];

    // 1. Pending Callbacks
    callbacks
      .filter((cb) => cb.status === 'Pending Call')
      .forEach((cb) => {
        const linkedClient = findClient(cb.phone);
        const linkedApp = findLatestApp(cb.phone);
        const sal = linkedClient?.monthlySalary || linkedApp?.financials.monthlyInHandIncome || 0;
        const cibil = linkedApp?.financials.estimatedCibilScore;
        const isInclusion = typeof cibil === 'number' && cibil > 0 && cibil < 650;
        const isHot = sal >= 35000 || (typeof cibil === 'number' && cibil >= 700);
        const priority: PriorityKind = isHot ? 'hot' : isInclusion ? 'inclusion' : 'warm';
        items.push({
          id: `cb-${cb.id}`,
          kind: 'callback',
          priority,
          priorityScore: isHot ? 92 : 80,
          title: `Callback Request · ${cb.loanCategory}`,
          subtitle: `${cb.language} · Pref Slot: ${cb.preferredSlot}${cb.estimatedCibil ? ` · CIBIL: ${cb.estimatedCibil}` : ''}`,
          clientName: cb.name,
          phone: cb.phone,
          email: linkedClient?.email || linkedApp?.customer.email,
          amount: linkedApp?.loanRequest.requestedAmount || linkedClient?.preApprovedLimit,
          cibil,
          partner: linkedApp?.assignedPartner || linkedClient?.preferredPartner,
          createdAt: cb.createdAt,
          followUpAt: cb.adminFollowUpAt || linkedClient?.adminFollowUpAt,
          followUpNote: cb.adminFollowUpNote || linkedClient?.adminFollowUpNote,
          isFollowUpDue: isDueTodayOrOverdue(cb.adminFollowUpAt || linkedClient?.adminFollowUpAt),
          app: linkedApp,
          client: linkedClient,
          callback: cb,
          defaultTemplate: 'callback_followup',
        });
      });

    // 2. Open GRO Tickets
    tickets
      .filter((tk) => tk.status !== 'Resolved')
      .forEach((tk) => {
        const linkedApp = apps.find((a) => a.id === tk.applicationId) || findLatestApp(tk.clientPhone);
        const linkedClient = findClient(tk.clientPhone);
        items.push({
          id: `tk-${tk.id}`,
          kind: 'ticket',
          priority: 'warm',
          priorityScore: 88,
          title: `GRO Ticket · ${tk.subject}`,
          subtitle: `${tk.id} · ${tk.category} · ${tk.description.slice(0, 72)}`,
          clientName: tk.clientName,
          phone: tk.clientPhone,
          email: linkedClient?.email || linkedApp?.customer.email,
          amount: linkedApp?.loanRequest.requestedAmount,
          cibil: linkedApp?.financials.estimatedCibilScore,
          partner: linkedApp?.assignedPartner,
          createdAt: tk.createdAt,
          followUpAt: tk.adminFollowUpAt || linkedClient?.adminFollowUpAt,
          followUpNote: tk.adminFollowUpNote || linkedClient?.adminFollowUpNote,
          isFollowUpDue: isDueTodayOrOverdue(tk.adminFollowUpAt || linkedClient?.adminFollowUpAt),
          app: linkedApp,
          client: linkedClient,
          ticket: tk,
          defaultTemplate: 'status_update',
        });
      });

    // 3. Loan Applications Requiring Docs / Aadhaar / ₹999 / Underwriting Action
    apps
      .filter((app) => {
        const hasPendingDoc = app.documents?.some(
          (d) =>
            d.status === 'Pending Review' ||
            d.status === 'Re-upload Requested' ||
            Boolean(d.fileDataUrl && d.status !== 'Verified')
        );
        const needsFeeReview =
          app.disbursalChecklist?.docFeeStatus === 'Under Verification' ||
          app.disbursalChecklist?.processingFeeStatus === 'Under Verification' ||
          (app.status === 'approved' && !app.disbursalChecklist?.docFeeEnabledByAdmin);
        const needsStageReview =
          app.status === 'submitted' ||
          app.status === 'docs_verified' ||
          app.status === 'sent_to_partner' ||
          app.status === 'underwriting';
        return hasPendingDoc || needsFeeReview || needsStageReview;
      })
      .forEach((app) => {
        const linkedClient = findClient(app.customer.mobile, app.customer.email);
        const pendingDocs = (app.documents || []).filter(
          (d) => d.status !== 'Verified' && d.status !== 'Not Uploaded'
        );
        const viewableDoc =
          pendingDocs.find((d) => Boolean(d.fileDataUrl)) ||
          app.documents?.find((d) => Boolean(d.fileDataUrl)) ||
          app.documents?.find((d) => /aadhaar|pan/i.test(d.name));

        const isFeeUtr =
          app.disbursalChecklist?.docFeeStatus === 'Under Verification' ||
          app.disbursalChecklist?.processingFeeStatus === 'Under Verification';
        const cibil = app.financials.estimatedCibilScore;
        const sal = app.financials.monthlyInHandIncome;
        const isInclusion = cibil > 0 && cibil < 650;
        const isHot =
          isFeeUtr || sal >= 35000 || cibil >= 700 || pendingDocs.some((d) => Boolean(d.fileDataUrl));
        const priority: PriorityKind = isHot ? 'hot' : isInclusion ? 'inclusion' : 'warm';

        const actionLabel =
          app.disbursalChecklist?.docFeeStatus === 'Under Verification'
            ? `Verify ₹999 UTR (${app.disbursalChecklist.docFeeUtr || 'Submitted'})`
            : app.disbursalChecklist?.processingFeeStatus === 'Under Verification'
            ? 'Verify Final Processing Fee & Release Loan'
            : pendingDocs.length > 0
            ? `Verify ${pendingDocs.length} Uploaded Doc${pendingDocs.length > 1 ? 's' : ''} (${pendingDocs
                .slice(0, 2)
                .map((d) => d.name.split(' ')[0])
                .join(', ')})`
            : `${getStatusMeta(app.status).label} · Needs Credit Decision`;

        items.push({
          id: `app-${app.id}`,
          kind: 'doc_review',
          priority,
          priorityScore: isFeeUtr ? 99 : isHot ? 90 : 75,
          title: `${app.id} · ${actionLabel}`,
          subtitle: `${app.loanRequest.loanType} (${formatINRShort(
            app.loanRequest.requestedAmount
          )}) · Salary ${formatINR(sal)}/m · CIBIL ${cibil} · ${app.assignedPartner}`,
          clientName: app.customer.fullName,
          phone: app.customer.mobile,
          email: app.customer.email,
          amount: app.loanRequest.requestedAmount,
          cibil,
          partner: app.assignedPartner,
          createdAt: app.updatedAt || app.createdAt,
          followUpAt: linkedClient?.adminFollowUpAt,
          followUpNote: linkedClient?.adminFollowUpNote,
          isFollowUpDue: isDueTodayOrOverdue(linkedClient?.adminFollowUpAt),
          app,
          client: linkedClient,
          previewableDoc: viewableDoc,
          defaultTemplate:
            app.status === 'approved'
              ? 'sanction_999'
              : pendingDocs.length === 0
              ? 'request_docs'
              : 'status_update',
        });
      });

    // 4. Registered Users Without Any Loan Application Yet
    clients
      .filter((c) => {
        const hasLoan = Boolean(findLatestApp(c.phone, c.email));
        const hasPendingCallback = callbacks.some(
          (cb) => cb.status === 'Pending Call' && normPhone(cb.phone) === normPhone(c.phone)
        );
        return !hasLoan && !hasPendingCallback && c.accountStatus === 'Active';
      })
      .forEach((c) => {
        const isHot =
          c.monthlySalary >= 35000 ||
          Boolean(c.kycSelfieDataUrl) ||
          Boolean(c.bankStatementUploadedAt);
        items.push({
          id: `cli-${c.id}`,
          kind: 'fresh_signup',
          priority: isHot ? 'hot' : 'warm',
          priorityScore: isHot ? 82 : 65,
          title: `Fresh Signup Without Loan · KYC: ${c.kycStatus}`,
          subtitle: `${c.city} · ${c.employmentType} (${formatINR(c.monthlySalary)}/mo) · Cap ${formatINRShort(
            c.preApprovedLimit
          )}`,
          clientName: `${c.firstName} ${c.lastName}`.trim(),
          phone: c.phone,
          email: c.email,
          amount: c.preApprovedLimit,
          partner: c.preferredPartner,
          createdAt: c.createdAt,
          followUpAt: c.adminFollowUpAt,
          followUpNote: c.adminFollowUpNote,
          isFollowUpDue: isDueTodayOrOverdue(c.adminFollowUpAt),
          client: c,
          previewableDoc: c.kycSelfieDataUrl
            ? {
                id: 'gate-selfie',
                name: 'Live Camera Selfie',
                category: 'Identity Proof',
                fileName: `Selfie_${c.id}.jpg`,
                uploadedAt: c.kycSelfieCapturedAt || c.createdAt,
                status: c.selfieStatus || 'Pending Review',
                fileDataUrl: c.kycSelfieDataUrl,
                mimeType: 'image/jpeg',
              }
            : undefined,
          defaultTemplate: 'pre_approved',
        });
      });

    return items.sort((a, b) => {
      if (a.isFollowUpDue !== b.isFollowUpDue) return a.isFollowUpDue ? -1 : 1;
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [apps, clients, callbacks, tickets]);

  const counts = useMemo(
    () => ({
      all: inboxItems.length,
      hot: inboxItems.filter((i) => i.priority === 'hot').length,
      callbacks: inboxItems.filter((i) => i.kind === 'callback').length,
      docs_reviews: inboxItems.filter((i) => i.kind === 'doc_review').length,
      tickets: inboxItems.filter((i) => i.kind === 'ticket').length,
      fresh_signups: inboxItems.filter((i) => i.kind === 'fresh_signup').length,
      followups_due: inboxItems.filter((i) => i.isFollowUpDue).length,
    }),
    [inboxItems]
  );

  const visibleItems = useMemo(() => {
    if (filter === 'all') return inboxItems;
    if (filter === 'hot') return inboxItems.filter((i) => i.priority === 'hot');
    if (filter === 'callbacks') return inboxItems.filter((i) => i.kind === 'callback');
    if (filter === 'docs_reviews') return inboxItems.filter((i) => i.kind === 'doc_review');
    if (filter === 'tickets') return inboxItems.filter((i) => i.kind === 'ticket');
    if (filter === 'fresh_signups') return inboxItems.filter((i) => i.kind === 'fresh_signup');
    if (filter === 'followups_due') return inboxItems.filter((i) => i.isFollowUpDue);
    return inboxItems;
  }, [inboxItems, filter]);

  const handleSaveFollowUp = (item: UnifiedInboxItem, followUpIso?: string) => {
    const noteText = (noteDrafts[item.id] ?? item.followUpNote ?? '').trim();
    const nextIso = followUpIso !== undefined ? followUpIso : item.followUpAt;
    if (item.callback) {
      updateCallbackRequest(item.callback.id, {
        adminFollowUpNote: noteText || undefined,
        adminFollowUpAt: nextIso || undefined,
      });
    }
    if (item.ticket) {
      updateGrievanceTicket(item.ticket.id, {
        adminFollowUpNote: noteText || undefined,
        adminFollowUpAt: nextIso || undefined,
      });
    }
    if (item.client) {
      updateRegisteredClient(item.client.id, {
        adminFollowUpNote: noteText || undefined,
        adminFollowUpAt: nextIso || undefined,
      });
    }
    loadAll();
    flash(`Saved follow-up note & schedule for ${item.clientName}.`);
  };

  const handleMarkDone = (item: UnifiedInboxItem) => {
    if (item.callback) {
      updateCallbackRequest(item.callback.id, {
        status: 'Spoken / Assessing',
        adminFollowUpNote:
          noteDrafts[item.id] ||
          item.callback.adminFollowUpNote ||
          'Contacted by Shivam Singh Rajput',
        adminFollowUpAt: undefined,
      });
      loadAll();
      flash(`Callback for ${item.clientName} marked Spoken / Assessing ✓`);
      return;
    }
    if (item.ticket) {
      updateGrievanceTicket(item.ticket.id, {
        status: 'Resolved',
        adminReply:
          noteDrafts[item.id] ||
          item.ticket.adminReply ||
          'Resolved by Credit Desk Relationship Manager.',
        resolvedAt: new Date().toISOString(),
        adminFollowUpAt: undefined,
      });
      loadAll();
      flash(`GRO Ticket ${item.ticket.id} marked Resolved ✓`);
      return;
    }
    if (item.client) {
      updateRegisteredClient(item.client.id, { adminFollowUpAt: undefined });
      loadAll();
      flash(`Cleared follow-up reminder for ${item.clientName} ✓`);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Action Inbox Banner + Follow-Up Due Strip */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-300 dark:border-amber-500/40 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-black text-[10px] uppercase tracking-wider inline-flex items-center gap-1">
                <Inbox className="w-3 h-3" />
                <span>Today&apos;s Unified Action Inbox</span>
              </span>
              {counts.followups_due > 0 && (
                <button
                  type="button"
                  onClick={() => setFilter('followups_due')}
                  className="px-2.5 py-0.5 rounded bg-rose-600 text-white font-black text-[10px] inline-flex items-center gap-1 animate-pulse"
                >
                  <Bell className="w-3 h-3" />
                  <span>{counts.followups_due} Follow-Ups Due Today</span>
                </button>
              )}
            </div>
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-1">
              Priority Queue — Callbacks, Uploaded Aadhaar/PAN Docs, GRO Tickets &amp; Fresh Signups
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Auto-sorted by urgency: 🔥 HOT leads (Salary ≥ ₹35k / CIBIL ≥ 700 / Docs Uploaded), ⚡ WARM follow-ups &amp; 🛡 500+ CIBIL inclusion pool.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center shrink-0">
            <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
              <span className="text-[10px] font-bold text-rose-700 dark:text-rose-300 block">
                🔥 HOT
              </span>
              <strong className="font-mono text-base font-black text-rose-700 dark:text-rose-400">
                {counts.hot}
              </strong>
            </div>
            <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
              <span className="text-[10px] font-bold text-amber-900 dark:text-amber-300 block">
                📞 Calls + GRO
              </span>
              <strong className="font-mono text-base font-black text-amber-900 dark:text-amber-300">
                {counts.callbacks + counts.tickets}
              </strong>
            </div>
            <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
              <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 block">
                🪪 Doc / ₹999
              </span>
              <strong className="font-mono text-base font-black text-emerald-700 dark:text-emerald-400">
                {counts.docs_reviews}
              </strong>
            </div>
          </div>
        </div>

        {/* Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: `All Actions (${counts.all})` },
            { id: 'hot', label: `🔥 HOT (${counts.hot})` },
            { id: 'followups_due', label: `⏰ Follow-Ups Due (${counts.followups_due})` },
            { id: 'docs_reviews', label: `🪪 Docs / Aadhaar / ₹999 (${counts.docs_reviews})` },
            { id: 'callbacks', label: `📞 Callbacks (${counts.callbacks})` },
            { id: 'tickets', label: `🎫 GRO Tickets (${counts.tickets})` },
            { id: 'fresh_signups', label: `👤 Fresh Signups (${counts.fresh_signups})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id as InboxFilter)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                filter === tab.id
                  ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 border-slate-900 dark:border-amber-400'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {toast && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* Queue Cards */}
        {visibleItems.length === 0 ? (
          <div className="p-8 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2 text-xs">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
            <strong className="text-sm text-slate-900 dark:text-white block">
              Inbox Clear for This Filter!
            </strong>
            <span className="text-slate-500 dark:text-slate-400 block">
              All callbacks, documents, GRO tickets &amp; follow-ups in this bucket are up to date.
            </span>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleItems.map((item) => {
              const waHref = buildAdminWhatsAppTemplateHref({
                templateId: item.defaultTemplate,
                phone: item.phone,
                clientName: item.clientName,
                amount: item.amount,
                fileId: item.app?.id,
                partner: item.partner,
                statusLabel: item.app ? getStatusMeta(item.app.status).label : undefined,
              });
              const draftNote = noteDrafts[item.id] ?? item.followUpNote ?? '';

              return (
                <div
                  key={item.id}
                  className={`p-4 rounded-2xl border transition-colors space-y-3 text-xs ${
                    item.isFollowUpDue
                      ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-300 dark:border-rose-800'
                      : 'bg-slate-50/70 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {/* Priority Tag */}
                        {item.priority === 'hot' ? (
                          <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black inline-flex items-center gap-1">
                            <Flame className="w-3 h-3" />
                            <span>HOT LEAD</span>
                          </span>
                        ) : item.priority === 'inclusion' ? (
                          <span className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-black inline-flex items-center gap-1">
                            <Shield className="w-3 h-3" />
                            <span>500+ CIBIL POOL</span>
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-black inline-flex items-center gap-1">
                            <Zap className="w-3 h-3" />
                            <span>WARM</span>
                          </span>
                        )}

                        {/* Kind Tag */}
                        <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[10px] inline-flex items-center gap-1">
                          {item.kind === 'callback' ? (
                            <PhoneCall className="w-3 h-3 text-amber-600" />
                          ) : item.kind === 'ticket' ? (
                            <Ticket className="w-3 h-3 text-rose-600" />
                          ) : item.kind === 'doc_review' ? (
                            <FileText className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <UserPlus className="w-3 h-3 text-sky-600" />
                          )}
                          <span>{item.title}</span>
                        </span>

                        {item.isFollowUpDue && item.followUpAt && (
                          <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200 font-mono font-bold text-[10px]">
                            ⏰ Due: {formatDate(item.followUpAt)}
                          </span>
                        )}

                        <span className="font-mono text-[10px] text-slate-400">
                          {formatDate(item.createdAt)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-baseline gap-2">
                        <strong className="text-sm font-black text-slate-900 dark:text-white">
                          {item.clientName}
                        </strong>
                        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          +91 {item.phone} {item.email ? `· ${item.email}` : ''}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-600 dark:text-slate-300">{item.subtitle}</p>
                    </div>

                    {/* Primary Action Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <a
                        href={`tel:+91${normPhone(item.phone)}`}
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold inline-flex items-center gap-1 hover:border-amber-400"
                      >
                        <Phone className="w-3.5 h-3.5 text-amber-600" />
                        <span>Call</span>
                      </a>

                      <div className="relative">
                        <div className="inline-flex rounded-lg overflow-hidden border border-emerald-600">
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              setOpenWaMenuId((prev) => (prev === item.id ? null : item.id))
                            }
                            className="px-1.5 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white font-black text-[10px] border-l border-emerald-500"
                            title="Choose Smart WhatsApp Template"
                          >
                            ▾
                          </button>
                        </div>

                        {openWaMenuId === item.id && (
                          <div className="absolute right-0 mt-1 w-64 z-30 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-1.5 space-y-1">
                            {ADMIN_WHATSAPP_TEMPLATES.map((tpl) => (
                              <a
                                key={tpl.id}
                                href={buildAdminWhatsAppTemplateHref({
                                  templateId: tpl.id,
                                  phone: item.phone,
                                  clientName: item.clientName,
                                  amount: item.amount,
                                  fileId: item.app?.id,
                                  partner: item.partner,
                                  statusLabel: item.app
                                    ? getStatusMeta(item.app.status).label
                                    : undefined,
                                })}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setOpenWaMenuId(null)}
                                className="block px-2.5 py-1.5 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-800 dark:text-slate-100"
                              >
                                <strong className="block text-[11px]">{tpl.label}</strong>
                                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                  {tpl.description}
                                </span>
                              </a>
                            ))}
                          </div>
                        )}
                      </div>

                      {item.previewableDoc && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxItem({
                              doc: item.previewableDoc!,
                              app: item.app,
                              client: item.client,
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Doc / Aadhaar</span>
                        </button>
                      )}

                      {item.client && (
                        <button
                          type="button"
                          onClick={() => onInspectClient360(item.client!.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>360° Desk</span>
                        </button>
                      )}

                      {item.app && (
                        <button
                          type="button"
                          onClick={() => onOpenApplication(item.app!)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-amber-400 font-bold inline-flex items-center gap-1"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Open File</span>
                        </button>
                      )}

                      {(item.callback || item.ticket || item.isFollowUpDue) && (
                        <button
                          type="button"
                          onClick={() => handleMarkDone(item)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 hover:bg-emerald-600 hover:text-white text-emerald-900 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 font-bold inline-flex items-center gap-1 transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Done ✓</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quick Call Note & Follow-Up Scheduler Row */}
                  <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex-1 flex items-center gap-1.5">
                      <input
                        type="text"
                        value={draftNote}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder="Quick call note (e.g. Client will upload Aadhaar front/back at 4 PM)..."
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[11px] text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveFollowUp(item)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-700 text-white font-bold text-[10px] shrink-0"
                      >
                        Save Note
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 shrink-0">
                      <CalendarClock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 mr-0.5" />
                      {[
                        {
                          label: '+2 Hrs',
                          iso: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
                        },
                        {
                          label: 'Today 5 PM',
                          iso: (() => {
                            const d = new Date();
                            d.setHours(17, 0, 0, 0);
                            return d.toISOString();
                          })(),
                        },
                        {
                          label: 'Tom 11 AM',
                          iso: (() => {
                            const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
                            d.setHours(11, 0, 0, 0);
                            return d.toISOString();
                          })(),
                        },
                      ].map((slot) => (
                        <button
                          key={slot.label}
                          type="button"
                          onClick={() => handleSaveFollowUp(item, slot.iso)}
                          className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 hover:border-amber-400"
                        >
                          {slot.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {lightboxItem && (() => {
        const app = lightboxItem.app;
        const c = lightboxItem.client;
        const borrowerCtx: LightboxBorrowerContext = {
          fullName: app?.customer.fullName || `${c?.firstName || ''} ${c?.lastName || ''}`.trim() || 'Borrower',
          mobile: app?.customer.mobile || c?.phone || '',
          email: app?.customer.email || c?.email,
          panNumber: app?.customer.panNumber || c?.panNumber,
          aadhaarLast4: app?.customer.aadhaarLast4,
          dob: app?.customer.dob,
          gender: app?.customer.gender,
          residenceType: app?.customer.residenceType,
          currentAddress: app?.customer.currentAddress || c?.city,
          city: app?.customer.city || c?.city,
          state: app?.customer.state,
          pincode: app?.customer.pincode,
          employmentType: app?.financials.employmentType || c?.employmentType,
          employerName: app?.financials.employerOrBusinessName,
          monthlyIncome: app?.financials.monthlyInHandIncome || c?.monthlySalary,
          cibilScore: app?.financials.estimatedCibilScore,
          bankName: app?.disbursalChecklist?.disbursalBankName || c?.bankStatementBankName,
          bankAccountLast4: app?.disbursalChecklist?.bankAccountLast4,
          ifscCode: app?.disbursalChecklist?.ifscCode,
          pennyDropVerified: app?.disbursalChecklist?.pennyDropVerified,
          applicationId: app?.id,
        };
        return (
          <AdminDocumentLightbox
            doc={lightboxItem.doc}
            borrower={borrowerCtx}
            onClose={() => setLightboxItem(null)}
            onVerifyAndLock={(note) => {
              if (lightboxItem.doc.id === 'gate-selfie' && c) {
                updateRegisteredClient(c.id, { selfieStatus: 'Verified' });
                flash(`Verified Selfie for ${c.firstName} ✓`);
              } else if (app) {
                updateApplication(app.id, {
                  documents: app.documents.map((d) =>
                    d.id === lightboxItem.doc.id
                      ? { ...d, status: 'Verified', reviewNote: note || 'Verified & Locked by Admin' }
                      : d
                  ),
                });
                flash(`Verified & Locked ${lightboxItem.doc.name} on ${app.id} ✓`);
              }
              loadAll();
              setLightboxItem(null);
            }}
            onEnableReupload={(note) => {
              if (lightboxItem.doc.id === 'gate-selfie' && c) {
                updateRegisteredClient(c.id, { selfieStatus: 'Re-upload Requested' });
              } else if (app) {
                updateApplication(app.id, {
                  documents: app.documents.map((d) =>
                    d.id === lightboxItem.doc.id
                      ? {
                          ...d,
                          status: 'Re-upload Requested',
                          reviewNote: note || 'Re-upload enabled by Admin',
                        }
                      : d
                  ),
                });
              }
              loadAll();
              setLightboxItem(null);
            }}
          />
        );
      })()}
    </div>
  );
};
