import React, { useEffect, useState } from 'react';
import { Settings } from 'lucide-react';

import AIProviderSettings from './components/AIProviderSettings.tsx';
import WelcomeScreen from './components/WelcomeScreen.tsx';
import { OmniVoxLogo } from './components/OmniVoxLogo.tsx';
import { VoiceStudio } from './components/VoiceStudio.tsx';

import {
  INITIAL_QC_TRACKING_ROWS,
} from './data/dossierData.ts';

import type {
  LanguageMode,
  OmniVoxResult,
  QcDeliveryStatus,
  QcTrackingEntry,
  TranscriptMode,
  UserRole,
} from './types/omnivox.ts';


const QC_STORAGE_KEY = 'omnivox_qc_tracking_rows_v1';
const SESSION_RESULT_KEY = 'omnivox_active_result_session_v1';
const ONBOARDING_STARTED_KEY = 'omnivox_onboarding_started';

export default function App() {
  const [showVaultPrompt, setShowVaultPrompt] = useState(false);
  const [entryStage, setEntryStage] = useState<'welcome' | 'connect' | 'studio'>('welcome');

  const [activeResult, setActiveResult] = useState<OmniVoxResult | null>(() => {
    try {
      const saved = sessionStorage.getItem(SESSION_RESULT_KEY);
      return saved ? JSON.parse(saved) as OmniVoxResult : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      if (activeResult) sessionStorage.setItem(SESSION_RESULT_KEY, JSON.stringify(activeResult));
      else sessionStorage.removeItem(SESSION_RESULT_KEY);
    } catch {
      // Session storage is best-effort; the active result remains in React state.
    }
  }, [activeResult]);

  const [studioPrefill, setStudioPrefill] = useState<{
    text: string;
    role: UserRole;
    languageMode: LanguageMode;
    mode: TranscriptMode;
    sourceLabel: string;
  } | null>(null);

  const [qcRows, setQcRows] = useState<QcTrackingEntry[]>(() => {
    try {
      const saved = localStorage.getItem(QC_STORAGE_KEY);

      if (saved) {
        const parsed = JSON.parse(saved) as QcTrackingEntry[];

        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Fallback to canonical initial rows.
    }

    return INITIAL_QC_TRACKING_ROWS;
  });



  useEffect(() => {
    try {
      localStorage.setItem(QC_STORAGE_KEY, JSON.stringify(qcRows));
    } catch {
      // Ignore storage quota errors.
    }
  }, [qcRows]);



  const handleLogResultToQc = (res: OmniVoxResult) => {
    const status: QcDeliveryStatus =
      res.status === 'Escalated'
        ? 'Escalated (Split into 10m chunks)'
        : res.safeguard.inaudibleFlagCount > 0
        ? 'Completed (1 inaudible flag)'
        : res.safeguard.passed
        ? 'Completed (QC Passed)'
        : 'Pending QC';

    const newRow: QcTrackingEntry = {
      id: `qc-${Date.now()}`,
      timestampIst: res.createdAtIst,
      userRole: res.userRole,
      languageMode: res.requestedLanguage,
      style: res.mode,
      inputReference: res.sourceLabel,
      notes:
        res.coreSummary[0] ||
        'Processed in OmniVox Voice Studio',

      rawTextPayload: res.originalSegments
        .map((s) => `[${s.timestamp}] ${s.speaker}: ${s.text}`)
        .join('\n'),

      noHallucinationVerified: res.status === 'Completed',
      bilingualUnicodeAligned: res.safeguard.passed,
      timestampsVerified: res.safeguard.translationParityValid,
      status,
      inaudibleCount: res.safeguard.inaudibleFlagCount,
    };

    setQcRows((prev) => [newRow, ...prev]);
  };

  if (entryStage === 'welcome') return <WelcomeScreen onConnect={() => { sessionStorage.setItem(ONBOARDING_STARTED_KEY, 'yes'); setEntryStage('connect'); }} />;

  if (entryStage === 'connect') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#061D2A] via-[#0B3445] to-[#123F56] px-4 py-8 sm:px-8">
        <div className="mx-auto max-w-5xl">
          <button type="button" onClick={() => { localStorage.setItem('omnivox_onboarding_complete', 'yes'); sessionStorage.removeItem(ONBOARDING_STARTED_KEY); setEntryStage('studio'); }} className="mb-6 text-sm font-semibold text-cyan-200 hover:text-white">← Back to Studio</button>
          <div className="mb-6 rounded-2xl border border-white/10 bg-white/5 p-6 text-white">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-200">Provider settings</p>
            <h1 className="mt-2 text-3xl font-extrabold">Connect a provider</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">Choose a provider, follow the short guide, and save your own key. You can return to your Studio at any time.</p>
          </div>
          <AIProviderSettings onContinue={() => { localStorage.setItem('omnivox_onboarding_complete', 'yes'); sessionStorage.removeItem(ONBOARDING_STARTED_KEY); setEntryStage('studio'); }} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden flex flex-col bg-gradient-to-br from-[#062B3D] via-[#0A465A] to-[#102F55] text-white">

      <header className="w-full min-h-20 bg-gradient-to-r from-[#073B52] via-[#075A73] to-[#087F8C] border-b border-cyan-700 text-white px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3 no-print">
        <OmniVoxLogo variant="banner" />
        <button type="button" onClick={() => setShowVaultPrompt(true)} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#F8D45C] px-3 py-2.5 text-xs font-extrabold text-[#073B52] shadow-md transition hover:bg-[#FFE58A] sm:px-5 sm:text-sm">
          <Settings className="h-4 w-4" /> Provider keys
        </button>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-5 sm:px-6 lg:px-8">
        <section className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-3 no-print">
          {[
            { title: 'Voice Studio', description: 'Capture live voice or upload recordings. Transcribe, translate and process.', target: 'omnivox-voice-studio', surface: 'border-[#62E8E2] bg-gradient-to-br from-[#20D6D0] via-[#0B9FB8] to-[#08658F]', heading: 'text-white', pill: 'bg-[#B9FFF8] text-[#06445B]' },
            { title: 'Edit Sync', description: 'Refine transcript segments and synchronise your edits.', target: 'omnivox-edit-sync', surface: 'border-[#8BC9F1] bg-gradient-to-br from-[#168EBB] via-[#1678B5] to-[#75BCEB]', heading: 'text-white', pill: 'bg-[#D7F0FF] text-[#073D63]' },
            { title: 'Ask OmniVox', description: 'Ask grounded questions about a completed transcript.', target: 'omnivox-ask', surface: 'border-[#C9A7E8] bg-gradient-to-br from-[#9B78C5] via-[#8062AD] to-[#604A8C]', heading: 'text-white', pill: 'bg-[#EDE2F8] text-[#493666]' },
          ].map((card) => (
            <button key={card.target} type="button" onClick={() => (document.getElementById(card.target) ?? document.getElementById('omnivox-voice-studio'))?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className={`rounded-2xl border-2 ${card.surface} p-4 text-left shadow-lg shadow-slate-900/10 transition hover:-translate-y-1 hover:shadow-xl sm:p-5`}>
              <span className={`text-base font-extrabold ${card.heading}`}>{card.title}</span>
              <span className="mt-2 block text-sm font-medium leading-6 text-white/95">{card.description}</span>
              <span className={`mt-3 inline-block rounded-full px-3 py-1.5 text-xs font-extrabold ${card.pill}`}>Open section →</span>
            </button>
          ))}
        </section>
        <div id="omnivox-voice-studio">
          <VoiceStudio
            result={activeResult}
            onResultChange={setActiveResult}
            onLogToQc={handleLogResultToQc}
            prefillInput={studioPrefill}
            onPrefillConsumed={() => setStudioPrefill(null)}
            onUnlockRequired={() => setShowVaultPrompt(true)}
          />
        </div>
      </main>

      <footer className="mt-auto w-full bg-gradient-to-r from-[#073B52] via-[#075A73] to-[#087F8C] px-4 py-5 text-white shadow-[0_-8px_24px_rgba(0,0,0,0.16)] sm:px-6 lg:px-8 no-print">
        <div className="mx-auto flex max-w-7xl flex-col items-center gap-3 text-center">
          <p className="max-w-4xl text-xs leading-6 text-cyan-50 sm:text-sm">
            <span className="mr-2 inline-flex rounded-full border border-cyan-200/50 bg-white/10 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-cyan-100">Note</span>
            AI model selection is automatic. OmniVox uses your connected Gemini or Groq key and selects a compatible model for each task. Manage your API key using <span className="font-extrabold text-[#FDE68A]">Provider keys</span> above.
          </p>
          <div className="h-px w-full max-w-5xl bg-cyan-100/25" />
          <div className="flex flex-col items-center justify-center gap-2 text-sm sm:flex-row sm:gap-3 sm:text-base">
            <span className="font-bold tracking-wide text-white">© 2026 <span className="mx-1 text-cyan-200">|</span> OmniVox</span>
            <span className="hidden text-cyan-200 sm:inline">•</span>
            <span className="text-cyan-50">Designed &amp; Developed by</span>
            <span className="rounded-lg border border-[#FDE047]/70 bg-[#FDE047] px-3 py-1.5 text-sm font-black tracking-wide text-[#073B52] shadow-md sm:text-base">Dr Joydip Chandra</span>
          </div>
        </div>
      </footer>

      {showVaultPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#061D2A]/75 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Unlock provider key">
          <div className="relative max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-3xl bg-gradient-to-br from-[#F1FAFC] to-white p-3 shadow-2xl sm:p-6">
            <button type="button" onClick={() => setShowVaultPrompt(false)} aria-label="Close provider setup" className="absolute right-4 top-4 z-10 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Close</button>
            <div className="mb-4 pr-16">
              <p className="text-xs font-bold uppercase tracking-widest text-cyan-700">Provider keys</p>
              <h2 className="mt-1 text-xl font-extrabold text-[#062430]">Manage your provider keys</h2>
              <p className="mt-1 text-sm text-slate-600">Connect a provider with your own API key. Your browser password manager may offer to save it.</p>
            </div>
            <AIProviderSettings onContinue={() => setShowVaultPrompt(false)} />
          </div>
        </div>
      )}


    </div>
  );
}
