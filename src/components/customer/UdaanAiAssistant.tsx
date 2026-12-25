import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  Sparkles,
  X,
  Send,
  RotateCcw,
  MessageSquare,
  AlertCircle,
  ShieldCheck,
  Loader2,
  Mic,
  Square,
  Volume2,
  VolumeX,
  ArrowRight,
  Navigation,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { AppAdminConfig, LoanApplication, RegisteredClient } from '../../types/loan';
import { getAppConfig, getWebsiteConfig } from '../../utils/storage';
import { apiUrl } from '../../utils/apiBase';
import {
  AssistantNavTarget,
  buildAssistantLoanSnapshot,
  getAssistantTargetMeta,
  validateAssistantNavigation,
} from '../../utils/assistantNavigator';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  viaVoice?: boolean;
  navTarget?: AssistantNavTarget;
  navLabel?: string;
  navSubtitle?: string;
  navNote?: string;
  navCorrected?: boolean;
  confidence?: number;
  detectedLanguage?: 'hinglish' | 'hindi' | 'english';
}

interface UdaanAiAssistantProps {
  client?: RegisteredClient | null;
  activeApp?: LoanApplication | null;
  allApps?: LoanApplication[];
  appConfigOverride?: Partial<AppAdminConfig>;
  canShowCibil?: boolean;
  canShowCreditCard?: boolean;
  showPartnersOverride?: boolean;
  onNavigate?: (target: AssistantNavTarget, appId?: string) => void;
  onQuickApply?: () => void;
  onQuickTrack?: () => void;
  insideClientApp?: boolean;
}

export const UdaanAiAssistant: React.FC<UdaanAiAssistantProps> = ({
  client,
  activeApp,
  allApps,
  appConfigOverride,
  canShowCibil = true,
  canShowCreditCard = false,
  showPartnersOverride,
  onNavigate,
  onQuickApply,
  onQuickTrack,
  insideClientApp = false,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [open, setOpen] = useState<boolean>(false);
  const [input, setInput] = useState<string>('');
  const [sending, setSending] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Voice recording & transcription state
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);
  const [recordSeconds, setRecordSeconds] = useState<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const maxRecordTimeoutRef = useRef<number | null>(null);

  // Voice playback (TTS) & smart auto-navigation controls
  const [speakReplies, setSpeakReplies] = useState<boolean>(false);
  const [autoOpenPages, setAutoOpenPages] = useState<boolean>(true);
  const [pendingNav, setPendingNav] = useState<{
    target: AssistantNavTarget;
    label: string;
    countdown: number;
  } | null>(null);
  const [arrivalToast, setArrivalToast] = useState<string | null>(null);
  const pendingNavIntervalRef = useRef<number | null>(null);
  const arrivalToastTimerRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const liveApps = useMemo(
    () => (allApps && allApps.length > 0 ? allApps : activeApp ? [activeApp] : []),
    [allApps, activeApp]
  );

  const loanSnapshot = useMemo(() => {
    const cms = getWebsiteConfig();
    const cfg = appConfigOverride || getAppConfig();
    return buildAssistantLoanSnapshot({
      client,
      activeApp,
      allApps: liveApps,
      appConfig: cfg,
      showPartners:
        typeof showPartnersOverride === 'boolean'
          ? showPartnersOverride
          : cms.showLendingPartners === true,
      canShowCibil,
      canShowCreditCard,
    });
  }, [client, activeApp, liveApps, appConfigOverride, showPartnersOverride, canShowCibil, canShowCreditCard]);

  const greetingText = useMemo(() => {
    if (client?.firstName) {
      if (loanSnapshot.hasPendingIssue) {
        return `Namaste ${client.firstName}! Main hoon Udaan Saathi Voice AI. Aapki file par ek important update (${loanSnapshot.pendingIssueTitle}) hai — bolkar ya likhkar poochein, main seedha us fix page par le jaunga!`;
      }
      return `Namaste ${client.firstName}! Main hoon Udaan Saathi Voice AI. Mic dabakar bolein ya likhein — loan status, KYC, fee, bank verify ya koi bhi dikkat ho, main sahi step bataunga aur seedha us page par le jaunga!`;
    }
    return 'Namaste! Main hoon Udaan Saathi — Udaan Finance ka Voice AI Assistant. Mic dabakar bolein ya sawal likhein — loan process, hamari khasiyat, ₹999 refundable deposit ya status check me turant madad milegi!';
  }, [client?.firstName, loanSnapshot.hasPendingIssue, loanSnapshot.pendingIssueTitle]);

  const starterChips = useMemo(() => {
    if (client && loanSnapshot.hasPendingIssue) {
      return [
        'Mera loan kahan ruka hai?',
        'Pending issue fix kholo',
        'Helpdesk se baat karni hai',
        '₹999 deposit refundable hai kya?',
      ];
    }
    if (client && loanSnapshot.hasActiveApp) {
      return [
        'Ab mera next step kya hai?',
        loanSnapshot.applicationStatus === 'approved'
          ? 'Disbursal desk kholo'
          : 'Mera live status dikhao',
        'Udaan Finance best kyun hai?',
        'Refund status check karo',
      ];
    }
    return [
      'Udaan Finance best kyun hai?',
      '₹999 deposit refundable hai kya?',
      'Loan apply karna hai',
      '500 CIBIL par loan milega?',
    ];
  }, [client, loanSnapshot.hasPendingIssue, loanSnapshot.hasActiveApp, loanSnapshot.applicationStatus]);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: greetingText,
      createdAt: new Date().toISOString(),
    },
  ]);

  const stopSpeech = () => {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore speech synthesis errors
    }
  };

  const speakText = (text: string, langHint: 'hinglish' | 'hindi' | 'english' = 'hinglish') => {
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const cleaned = text.replace(/[*_`#]/g, '').replace(/→/g, '').trim();
      if (!cleaned) return;
      const utter = new SpeechSynthesisUtterance(cleaned);
      const voices = window.speechSynthesis.getVoices();
      const preferredLocale = langHint === 'english' ? 'en-IN' : 'hi-IN';
      const exactVoice =
        voices.find((v) => v.lang.toLowerCase() === preferredLocale.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(preferredLocale.slice(0, 2))) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en-in')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('hi'));
      if (exactVoice) utter.voice = exactVoice;
      utter.lang = exactVoice?.lang || preferredLocale;
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore TTS errors silently
    }
  };

  const cancelPendingNav = () => {
    if (pendingNavIntervalRef.current) {
      window.clearInterval(pendingNavIntervalRef.current);
      pendingNavIntervalRef.current = null;
    }
    setPendingNav(null);
  };

  const executeNavigation = (target: AssistantNavTarget, labelOverride?: string) => {
    cancelPendingNav();
    const safeCheck = validateAssistantNavigation(target, loanSnapshot);
    const finalTarget = safeCheck.target;
    if (finalTarget === 'none') return;

    const meta = getAssistantTargetMeta(finalTarget, loanSnapshot.isLoggedIn);
    const finalLabel = labelOverride && !safeCheck.corrected ? labelOverride : meta.label;

    if (onNavigate) {
      onNavigate(finalTarget, loanSnapshot.applicationId);
    } else if (finalTarget === 'apply_loan' && onQuickApply) {
      onQuickApply();
    } else if ((finalTarget === 'loans' || finalTarget === 'track_public') && onQuickTrack) {
      onQuickTrack();
    }

    setOpen(false);
    setArrivalToast(`Opened: ${finalLabel}`);
    if (arrivalToastTimerRef.current) {
      window.clearTimeout(arrivalToastTimerRef.current);
    }
    arrivalToastTimerRef.current = window.setTimeout(() => {
      setArrivalToast(null);
    }, 3600);
  };

  const scheduleAutoNavigation = (target: AssistantNavTarget, label: string) => {
    cancelPendingNav();
    setPendingNav({ target, label, countdown: 2 });
    let remaining = 2;
    pendingNavIntervalRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (pendingNavIntervalRef.current) {
          window.clearInterval(pendingNavIntervalRef.current);
          pendingNavIntervalRef.current = null;
        }
        executeNavigation(target, label);
      } else {
        setPendingNav((prev) => (prev ? { ...prev, countdown: remaining } : null));
      }
    }, 900);
  };

  const cleanupRecording = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (maxRecordTimeoutRef.current) {
      window.clearTimeout(maxRecordTimeoutRef.current);
      maxRecordTimeoutRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore track stop error
        }
      });
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore unmount cleanup
      }
      cleanupRecording();
      cancelPendingNav();
      stopSpeech();
      if (arrivalToastTimerRef.current) window.clearTimeout(arrivalToastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [open, messages, sending, isTranscribing, pendingNav]);

  const sendMessage = async (rawText: string, viaVoice = false) => {
    const clean = rawText.trim();
    if (!clean || sending) return;

    cancelPendingNav();
    setErrorMsg(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
      viaVoice,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const cms = getWebsiteConfig();
      const appCfg = appConfigOverride || getAppConfig();
      const response = await fetch(apiUrl('/api/assistant/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: messages
            .filter((m) => m.id !== 'welcome')
            .slice(-8)
            .map((m) => ({ role: m.role, text: m.text })),
          context: {
            companyName: cms.companyLegalName || 'Udaan Finance Private Limited',
            helplinePhone: cms.helplinePhone,
            supportEmail: cms.supportEmail,
            officeAddress: cms.officeAddress,
            zeroProcessingFee: cms.zeroProcessingFeeMode !== false,
            docFeeAmount: appCfg.documentationFeeAmount ?? 999,
            showPartners: loanSnapshot.showPartners,
            customerFirstName: client?.firstName || undefined,
            activeLoanId: loanSnapshot.applicationId || undefined,
            activeLoanStatus: loanSnapshot.applicationStatus || undefined,
          },
          loanSnapshot,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        reply?: string;
        navigateTo?: AssistantNavTarget;
        confidence?: number;
        autoNavigate?: boolean;
        reasonLabel?: string;
        serverNote?: string;
        detectedLanguage?: 'hinglish' | 'hindi' | 'english';
        error?: string;
      };

      if (!response.ok || !data.ok || !data.reply) {
        setErrorMsg(
          data.error || 'Abhi reply nahi aa paya. Kripya thodi der baad dubara koshish karein.'
        );
        return;
      }

      const rawTarget = (data.navigateTo || 'none') as AssistantNavTarget;
      const clientCheck = validateAssistantNavigation(rawTarget, loanSnapshot);
      const finalTarget = clientCheck.target;
      const targetMeta = getAssistantTargetMeta(finalTarget, loanSnapshot.isLoggedIn);
      const finalLabel =
        finalTarget === 'none'
          ? ''
          : clientCheck.corrected
          ? targetMeta.label
          : data.reasonLabel || targetMeta.label;
      const combinedNote = clientCheck.correctionNote || data.serverNote || undefined;
      const confidence = Math.max(0, Math.min(1, Number(data.confidence) || 0));
      const detectedLanguage = data.detectedLanguage || 'hinglish';

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.reply!,
          createdAt: new Date().toISOString(),
          navTarget: finalTarget,
          navLabel: finalLabel,
          navSubtitle: targetMeta.subtitle,
          navNote: combinedNote,
          navCorrected: clientCheck.corrected,
          confidence,
          detectedLanguage,
        },
      ]);

      // Speak answer aloud when voice speaker mode is enabled (or if user asked via voice & speaker toggled)
      if (speakReplies) {
        speakText(data.reply, detectedLanguage);
      }

      // Auto-navigate ONLY when logged in (or for public apply/track), high confidence, and user enabled Auto-Open
      const canAutoJump =
        autoOpenPages &&
        Boolean(data.autoNavigate) &&
        finalTarget !== 'none' &&
        confidence >= 0.72 &&
        (loanSnapshot.isLoggedIn || finalTarget === 'apply_loan' || finalTarget === 'track_public' || finalTarget === 'calculator' || finalTarget === 'login');

      if (canAutoJump) {
        scheduleAutoNavigation(finalTarget, finalLabel);
      }
    } catch {
      setErrorMsg('Network issue aa raha hai. Please apna internet check karke retry karein.');
    } finally {
      setSending(false);
    }
  };

  const stopRecording = () => {
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    } catch {
      cleanupRecording();
      setIsRecording(false);
    }
  };

  const toggleVoiceRecording = async () => {
    if (sending || isTranscribing) return;
    if (isRecording) {
      stopRecording();
      return;
    }

    stopSpeech();
    cancelPendingNav();
    setErrorMsg(null);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Is browser me microphone support nahi hai. Chrome me open karein ya type karke poochein.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenType = preferredTypes.find((mt) => {
        try {
          return MediaRecorder.isTypeSupported(mt);
        } catch {
          return false;
        }
      });

      const recorder = chosenType
        ? new MediaRecorder(stream, { mimeType: chosenType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      const chunks: Blob[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        cleanupRecording();
        mediaRecorderRef.current = null;
        setIsRecording(false);
        setRecordSeconds(0);

        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 450) {
          setErrorMsg('Awaaz saaf nahi aayi. Mic button dabakar 1-2 second clear bolein.');
          return;
        }

        setIsTranscribing(true);
        try {
          const base64Audio = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Audio read failed'));
            reader.readAsDataURL(blob);
          });

          const resp = await fetch(apiUrl('/api/voice/transcribe'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64Audio,
              mimeType: recorder.mimeType || 'audio/webm',
              language: 'hi',
              mode: 'assistant',
            }),
          });

          const data = (await resp.json().catch(() => ({}))) as {
            ok?: boolean;
            transcript?: string;
            error?: string;
          };

          if (!resp.ok || !data.transcript) {
            setErrorMsg(
              data.error || 'Awaaz samajh nahi aayi. Dubara mic dabakar bolein ya neeche type karein.'
            );
            return;
          }

          setErrorMsg(null);
          await sendMessage(data.transcript, true);
        } catch {
          setErrorMsg('Voice upload network issue aa gaya. Kripya dubara try karein.');
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
      // Auto-stop after 15 seconds so clips stay crisp and fast
      maxRecordTimeoutRef.current = window.setTimeout(() => {
        stopRecording();
      }, 15000);
    } catch {
      cleanupRecording();
      setIsRecording(false);
      setErrorMsg('Microphone permission allow karein taaki bolkar sawal pooch sakein.');
    }
  };

  const handleReset = () => {
    stopSpeech();
    cancelPendingNav();
    setErrorMsg(null);
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        text: greetingText,
        createdAt: new Date().toISOString(),
      },
    ]);
  };

  return (
    <>
      {/* Subtle Arrival Toast after auto-navigation */}
      <AnimatePresence>
        {arrivalToast && !open && (
          <motion.div
            key="ai-arrival-toast"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
            className="fixed right-3 sm:right-5 bottom-[188px] sm:bottom-[142px] z-[46] no-print rounded-2xl bg-[#07142B] text-white border border-amber-400/80 shadow-xl px-3.5 py-2 flex items-center gap-2 text-xs font-bold"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{arrivalToast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Trigger Button — identically animated inside Client App & Public Website, cleanly stacked above Callback/WhatsApp dock */}
      <AnimatePresence>
        {!open && (
          <motion.button
            key="ai-fab"
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open Udaan Saathi Voice AI Assistant"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.8, y: 12 }}
            animate={
              prefersReducedMotion
                ? { opacity: 1, scale: 1, y: 0 }
                : { opacity: 1, scale: 1, y: [0, -4, 0] }
            }
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.85, y: 8 }}
            transition={
              prefersReducedMotion
                ? { duration: 0.2 }
                : {
                    opacity: { duration: 0.25 },
                    scale: { type: 'spring', stiffness: 360, damping: 24 },
                    y: { duration: 2.8, repeat: Infinity, ease: 'easeInOut' },
                  }
            }
            className="fixed right-3 sm:right-5 bottom-[128px] sm:bottom-[80px] z-[45] no-print rounded-full bg-gradient-to-r from-[#07142B] via-[#0B254D] to-[#07142B] hover:from-[#0B254D] hover:to-[#0E3166] text-white border-2 border-amber-400/90 shadow-xl shadow-slate-950/35 pl-3 pr-4 py-2 inline-flex items-center gap-2 transition-transform active:scale-95"
          >
            <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-slate-950 shrink-0">
              {!prefersReducedMotion && (
                <motion.span
                  aria-hidden="true"
                  animate={{ scale: [1, 1.6, 1], opacity: [0.6, 0, 0.6] }}
                  transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute inset-0 rounded-full border-2 border-amber-300"
                />
              )}
              <Mic className="w-4 h-4 relative z-10" />
            </span>
            <div className="text-left leading-tight">
              <span className="text-xs font-black text-white block whitespace-nowrap flex items-center gap-1">
                Udaan Saathi AI
                <Sparkles className="w-3 h-3 text-amber-300" />
              </span>
              <span className="text-[10px] font-semibold text-amber-300 block whitespace-nowrap">
                {loanSnapshot.hasPendingIssue ? 'Fix Issue with Voice' : 'Bolkar Poochein'}
              </span>
            </div>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Slide-Up Voice + Smart Navigator Panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="ai-panel"
            role="dialog"
            aria-label="Udaan Saathi Voice AI Assistant"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="fixed right-3 sm:right-5 left-3 sm:left-auto bottom-[76px] sm:bottom-[80px] z-[60] no-print sm:w-[390px] max-h-[78vh] sm:max-h-[580px] flex flex-col rounded-3xl overflow-hidden bg-white dark:bg-slate-950 border-2 border-amber-400/75 shadow-2xl"
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-[#07142B] via-[#0B2042] to-[#07142B] text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-300 to-amber-500 text-slate-950 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <strong className="text-sm font-black text-white block leading-tight truncate">
                    Udaan Saathi Voice AI
                  </strong>
                  <span className="text-[10.5px] text-amber-300 font-semibold block truncate">
                    Step-Verified Smart Guide
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const next = !speakReplies;
                    setSpeakReplies(next);
                    if (!next) stopSpeech();
                  }}
                  aria-label={speakReplies ? 'Mute voice replies' : 'Read replies aloud'}
                  title={speakReplies ? 'Voice reply ON' : 'Voice reply OFF'}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                    speakReplies
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                >
                  {speakReplies ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  aria-label="Reset conversation"
                  title="New chat"
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopSpeech();
                    cancelPendingNav();
                    setOpen(false);
                  }}
                  aria-label="Close AI assistant"
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Live Authoritative Step Strip (Prevents wrong-step confusion) */}
            {loanSnapshot.isLoggedIn && (
              <div
                className={`px-3.5 py-2 border-b flex items-center justify-between gap-2 shrink-0 text-[11px] ${
                  loanSnapshot.hasPendingIssue
                    ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100'
                    : 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-950 dark:text-emerald-100'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {loanSnapshot.hasPendingIssue ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  )}
                  <div className="min-w-0 leading-tight">
                    <span className="font-black block truncate">
                      {loanSnapshot.exactNextStep.shortLabel}
                    </span>
                    <span className="text-[10px] opacity-80 block truncate">
                      Live Step: {loanSnapshot.exactNextStep.progressLabel}
                    </span>
                  </div>
                </div>
                {loanSnapshot.exactNextStep.target !== 'none' && (
                  <button
                    type="button"
                    onClick={() =>
                      executeNavigation(
                        loanSnapshot.exactNextStep.target,
                        loanSnapshot.exactNextStep.shortLabel
                      )
                    }
                    className={`px-2.5 py-1 rounded-lg font-black text-[10.5px] shrink-0 transition-colors ${
                      loanSnapshot.hasPendingIssue
                        ? 'bg-rose-600 hover:bg-rose-500 text-white'
                        : 'bg-[#082958] hover:bg-[#0B3570] text-amber-300'
                    }`}
                  >
                    Open →
                  </button>
                )}
              </div>
            )}

            {/* Messages Area */}
            <div
              ref={scrollRef}
              className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50 dark:bg-slate-900/60"
            >
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap shadow-2xs ${
                      m.role === 'user'
                        ? 'bg-[#082958] text-white rounded-br-sm font-medium'
                        : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-bl-sm'
                    }`}
                  >
                    {m.viaVoice && m.role === 'user' && (
                      <span className="inline-flex items-center gap-1 text-[9.5px] font-bold text-amber-300 mb-1 block">
                        <Mic className="w-2.5 h-2.5" /> Voice query
                      </span>
                    )}
                    <span>{m.text}</span>
                    {m.role === 'assistant' && m.id !== 'welcome' && (
                      <div className="mt-1.5 flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => speakText(m.text, m.detectedLanguage || 'hinglish')}
                          aria-label="Listen to reply"
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 hover:text-[#082958] dark:text-slate-400 dark:hover:text-amber-300 transition-colors"
                        >
                          <Volume2 className="w-3 h-3" />
                          <span>Suno</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Verified Step Navigation Action Card */}
                  {m.role === 'assistant' && m.navTarget && m.navTarget !== 'none' && (
                    <div className="mt-1.5 max-w-[88%] w-full">
                      <button
                        type="button"
                        onClick={() => executeNavigation(m.navTarget!, m.navLabel)}
                        className="w-full text-left rounded-xl p-2.5 bg-gradient-to-r from-amber-50 to-white dark:from-slate-800 dark:to-slate-900 border border-amber-400/80 hover:border-amber-500 shadow-2xs flex items-center justify-between gap-2 transition-all active:scale-[0.99]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-[#082958] text-amber-300 flex items-center justify-center shrink-0">
                            <Navigation className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0 leading-tight">
                            <strong className="text-[11.5px] font-black text-slate-900 dark:text-white block truncate">
                              {m.navLabel}
                            </strong>
                            <span className="text-[10px] text-slate-600 dark:text-slate-300 block truncate">
                              {m.navNote || m.navSubtitle}
                            </span>
                          </div>
                        </div>
                        <span className="w-6 h-6 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              ))}

              {/* Active Auto-Navigate Countdown Banner */}
              {pendingNav && (
                <motion.div
                  initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="p-2.5 rounded-2xl bg-[#07142B] text-white border border-amber-400 flex items-center justify-between gap-2 text-[11px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300 shrink-0" />
                    <span className="truncate font-bold">
                      Opening {pendingNav.label} in {pendingNav.countdown}s...
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={cancelPendingNav}
                    className="px-2 py-0.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-bold text-[10px] shrink-0"
                  >
                    Roko
                  </button>
                </motion.div>
              )}

              {isTranscribing && (
                <div className="flex justify-end">
                  <div className="rounded-2xl rounded-br-sm bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 px-3.5 py-2 inline-flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-amber-100">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
                    <span>Awaaz samajh raha hoon...</span>
                  </div>
                </div>
              )}

              {sending && (
                <div className="flex justify-start">
                  <div className="rounded-2xl rounded-bl-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
                    <span>Aapka live step verify kar raha hoon...</span>
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-[11px] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="flex-1">{errorMsg}</span>
                </div>
              )}

              {/* Quick Starter Chips */}
              {messages.length <= 2 && !sending && !isRecording && !isTranscribing && (
                <div className="pt-1 flex flex-wrap gap-1.5">
                  {starterChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => void sendMessage(chip)}
                      className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-950/70 border border-amber-300/80 dark:border-amber-700/70 text-[11px] font-bold text-slate-900 dark:text-amber-200 text-left transition-colors"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Recording Live Strip */}
            <AnimatePresence>
              {isRecording && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="bg-rose-600 text-white px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-bold shrink-0"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
                    <span>Sun raha hoon... ({recordSeconds}s) Clear bolein</span>
                  </div>
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="px-2.5 py-1 rounded-lg bg-white text-rose-700 text-[11px] font-black"
                  >
                    Send
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Quick Bar: Auto-Open toggle + Shortcuts */}
            <div className="px-3 py-1.5 bg-white dark:bg-slate-950 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAutoOpenPages((v) => !v)}
                className={`px-2 py-1 rounded-lg text-[10.5px] font-bold inline-flex items-center gap-1 transition-colors ${
                  autoOpenPages
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800'
                    : 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                }`}
              >
                <Navigation className="w-3 h-3" />
                <span>Auto-Open: {autoOpenPages ? 'ON' : 'OFF'}</span>
              </button>
              <div className="flex items-center gap-1.5">
                {onQuickApply && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onQuickApply();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10.5px] font-black transition-colors"
                  >
                    Apply →
                  </button>
                )}
                {onQuickTrack && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onQuickTrack();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-[10.5px] font-bold transition-colors"
                  >
                    Status
                  </button>
                )}
              </div>
            </div>

            {/* Voice + Text Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage(input);
              }}
              className="p-2.5 bg-white dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0"
            >
              <button
                type="button"
                onClick={() => void toggleVoiceRecording()}
                disabled={sending || isTranscribing}
                aria-label={isRecording ? 'Stop voice recording' : 'Speak your question'}
                title={isRecording ? 'Tap to send voice' : 'Bolkar poochein'}
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all active:scale-95 ${
                  isRecording
                    ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-md animate-pulse'
                    : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                } disabled:opacity-45`}
              >
                {isRecording ? (
                  <Square className="w-4 h-4 fill-current" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>
              <div className="relative flex-1 min-w-0">
                <MessageSquare className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={sending || isRecording || isTranscribing}
                  placeholder={isRecording ? 'Bolte rahein...' : 'Bolein ya sawal likhein...'}
                  className="w-full min-h-[40px] pl-8 pr-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
              <button
                type="submit"
                disabled={sending || isRecording || isTranscribing || !input.trim()}
                aria-label="Send message"
                className="w-10 h-10 rounded-xl bg-[#082958] hover:bg-[#0B3570] disabled:opacity-45 text-amber-300 flex items-center justify-center shrink-0 transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>

            {/* Safe Reminder Footer */}
            <div className="px-3 py-1 bg-slate-50 dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 text-[9.5px] text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1 shrink-0">
              <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
              <span>OTP, PIN ya CVV kabhi share na karein.</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
