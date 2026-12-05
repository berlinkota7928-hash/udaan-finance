import React, { useState, useEffect } from 'react';
import { LendingPartnerInfo } from '../../types/loan';
import {
  getPartnersConfig,
  savePartnersConfig,
  getShowLendingPartners,
  setShowLendingPartnersMaster,
} from '../../utils/storage';
import { PartnerLogo } from '../common/BankLogos';
import { Mail, Check, Award, Edit3, Save, X, Eye, EyeOff } from 'lucide-react';

export const PartnersManager: React.FC = () => {
  const [partners, setPartners] = useState<LendingPartnerInfo[]>(getPartnersConfig());
  const [showWebsitePartners, setShowWebsitePartners] = useState<boolean>(() =>
    getShowLendingPartners()
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editInterest, setEditInterest] = useState<string>('');
  const [editTat, setEditTat] = useState<string>('');
  const [editMinCibil, setEditMinCibil] = useState<number>(700);
  const [editPayout, setEditPayout] = useState<string>('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    const onSync = () => {
      setPartners(getPartnersConfig());
      setShowWebsitePartners(getShowLendingPartners());
    };
    window.addEventListener('vittriddhi_storage_update', onSync);
    return () => window.removeEventListener('vittriddhi_storage_update', onSync);
  }, []);

  const handleToggleMasterVisibility = () => {
    const next = !showWebsitePartners;
    setShowLendingPartnersMaster(next);
    setShowWebsitePartners(next);
    setSavedNotice(
      next
        ? '✅ Website & App Lending Partners turned ON — all active partners are visible live.'
        : '🙈 Website & App Lending Partners turned OFF — all lending partners are now hidden from visitors & clients.'
    );
    setTimeout(() => setSavedNotice(null), 4000);
  };

  const handleStartEdit = (p: LendingPartnerInfo) => {
    setEditingId(p.id);
    setEditInterest(p.interestRange);
    setEditTat(p.turnaroundTime);
    setEditMinCibil(p.minCibil);
    setEditPayout(p.dsaPayoutSlab || '1.50% - 2.00%');
  };

  const handleSavePartner = (id: string) => {
    const updated = partners.map((p) =>
      p.id === id
        ? {
            ...p,
            interestRange: editInterest,
            turnaroundTime: editTat,
            minCibil: Number(editMinCibil) || p.minCibil,
            dsaPayoutSlab: editPayout,
          }
        : p
    );
    setPartners(updated);
    savePartnersConfig(updated);
    setEditingId(null);
    setSavedNotice('Partner underwriting policy & DSA payout updated live.');
    setTimeout(() => setSavedNotice(null), 3000);
  };

  const handleToggleActive = (id: string) => {
    const updated = partners.map((p) =>
      p.id === id ? { ...p, isActive: p.isActive === false ? true : false } : p
    );
    setPartners(updated);
    savePartnersConfig(updated);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
            Institutional Lending Partner Control Master
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Control active partner desks, edit interest ROI bands, CIBIL cutoffs, turnaround SLAs, and DSA payout slabs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleMasterVisibility}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 border transition-colors shadow-2xs ${
              showWebsitePartners
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                : 'bg-slate-900 hover:bg-slate-800 text-amber-300 border-slate-700'
            }`}
          >
            {showWebsitePartners ? (
              <Eye className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <EyeOff className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              Website Visibility: {showWebsitePartners ? 'ON (All Shown)' : 'OFF (All Hidden)'}
            </span>
          </button>

          <span className="text-xs text-amber-950 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/60 px-3 py-1.5 rounded-md border border-amber-300 dark:border-amber-800 font-bold flex items-center gap-1.5 shadow-2xs">
            <Award className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
            <span>{partners.filter((p) => p.isActive !== false).length} Active Lending Desks</span>
          </span>
        </div>
      </div>

      {savedNotice && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-semibold text-emerald-800 dark:text-emerald-200">
          {savedNotice}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {partners.map((partner) => {
          const isEditing = editingId === partner.id;
          const isActive = partner.isActive !== false;
          const payoutSlab =
            partner.dsaPayoutSlab ||
            (partner.name === 'Si Creva Capital'
              ? '2.25% - 2.75%'
              : partner.name === 'Aditya Birla Capital'
              ? '1.65% - 2.00%'
              : '1.25% - 1.60%');

          return (
            <div
              key={partner.id}
              className={`bg-white dark:bg-slate-900 rounded-xl border shadow-xs flex flex-col justify-between overflow-hidden transition-all ${
                isActive ? 'border-amber-200/80 dark:border-amber-800/60 hover:border-amber-400 dark:hover:border-amber-500' : 'border-slate-200 dark:border-slate-800 opacity-75'
              }`}
            >
              <div className="p-5 border-b border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                    {partner.type}
                  </span>
                  <button
                    onClick={() => handleToggleActive(partner.id)}
                    className={`px-2.5 py-0.5 rounded text-[11px] font-bold border transition-colors ${
                      isActive
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    {isActive ? 'Active Desk' : 'Paused'}
                  </button>
                </div>

                <div className="py-1 flex items-center justify-between gap-2">
                  <div className="inline-block dark:bg-white dark:px-2 dark:py-0.5 dark:rounded-lg">
                    <PartnerLogo partner={partner.name} size="md" variant="full" />
                  </div>
                  {!isEditing ? (
                    <button
                      onClick={() => handleStartEdit(partner)}
                      className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-amber-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                      title="Edit partner limits & ROI"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      onClick={() => setEditingId(null)}
                      className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-700 dark:hover:text-rose-400 rounded-lg"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {isEditing ? (
                  <div className="space-y-2.5 p-3 bg-amber-50 dark:bg-amber-950/30 rounded-xl border border-amber-300 dark:border-amber-800 text-xs">
                    <div>
                      <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase block mb-0.5">
                        Interest ROI Range
                      </label>
                      <input
                        type="text"
                        value={editInterest}
                        onChange={(e) => setEditInterest(e.target.value)}
                        className="w-full p-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded font-mono text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase block mb-0.5">
                          TAT
                        </label>
                        <input
                          type="text"
                          value={editTat}
                          onChange={(e) => setEditTat(e.target.value)}
                          className="w-full p-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded font-mono text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase block mb-0.5">
                          Min CIBIL
                        </label>
                        <input
                          type="number"
                          value={editMinCibil}
                          onChange={(e) => setEditMinCibil(Number(e.target.value))}
                          className="w-full p-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded font-mono text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase block mb-0.5">
                        DSA Payout Slab
                      </label>
                      <input
                        type="text"
                        value={editPayout}
                        onChange={(e) => setEditPayout(e.target.value)}
                        className="w-full p-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded font-mono text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <button
                      onClick={() => handleSavePartner(partner.id)}
                      className="w-full py-2 bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center justify-center gap-1.5 text-xs"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Policy</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 p-3 bg-amber-50/50 dark:bg-slate-800/70 rounded-lg border border-amber-200/60 dark:border-slate-700 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 block uppercase font-bold">Interest ROI</span>
                      <strong className="font-mono text-slate-900 dark:text-white">{partner.interestRange}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block uppercase font-medium">Turnaround</span>
                      <strong className="font-mono text-slate-900 dark:text-white">{partner.turnaroundTime}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block uppercase font-medium">Min CIBIL</span>
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">{partner.minCibil}+</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block uppercase font-medium">DSA Payout</span>
                      <strong className="font-mono text-amber-900 dark:text-amber-300">{payoutSlab}</strong>
                    </div>
                  </div>
                )}
              </div>

              <div className="p-5 space-y-3 text-xs">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Direct Credit Desk Submission
                  </span>
                  <p className="text-slate-700 dark:text-slate-200 font-medium">{partner.contactDeskName}</p>
                  <a
                    href={`mailto:${partner.submissionEmail}`}
                    className="text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 font-mono text-[11px] mt-0.5"
                  >
                    <Mail className="w-3 h-3" />
                    <span>{partner.submissionEmail}</span>
                  </a>
                </div>

                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Channel Highlights
                  </span>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                    {partner.features.slice(0, 3).map((f, i) => (
                      <li key={i} className="flex items-start gap-1.5 text-[11px]">
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
