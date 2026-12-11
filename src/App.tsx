import React, { useEffect, useMemo, useState } from 'react';
import {
  ClipboardList,
  Download,
  FileCode2,
  Menu,
  Mic2,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';

import AIProviderSettings from './components/AIProviderSettings.tsx';
import WelcomeScreen from './components/WelcomeScreen.tsx';
import { GuardrailsRedTeam } from './components/GuardrailsRedTeam.tsx';
import { IntakeQcSheet } from './components/IntakeQcSheet.tsx';
import { OmniVoxLogo } from './components/OmniVoxLogo.tsx';
import { PortableSkillHub } from './components/PortableSkillHub.tsx';
import { VoiceStudio } from './components/VoiceStudio.tsx';

import {
  INITIAL_QC_TRACKING_ROWS,
  PORTABLE_SKILL_MD,
  SUBMISSION_CHECKLIST,
} from './data/dossierData.ts';

import type {
  LanguageMode,
  OmniVoxResult,
  QcDeliveryStatus,
  QcTrackingEntry,
  TranscriptMode,
  UserRole,
} from './types/omnivox.ts';

import { downloadUtf8File } from './utils/exporters.ts';

type WorkspaceView =
  | 'studio'
  | 'intake'
  | 'guardrails'
  | 'skill'
  | 'providers';

const QC_STORAGE_KEY = 'omnivox_qc_tracking_rows_v1';
const CHECKLIST_STORAGE_KEY = 'omnivox_submission_checklist_v1';

const NAV_ITEMS: Array<{
  id: WorkspaceView;
  label: string;
  breadcrumb: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'studio',
    label: 'Voice Studio',
    breadcrumb: 'Voice Studio',
    icon: Mic2,
  },
  {
    id: 'intake',
    label: 'Intake & QC Sheet',
    breadcrumb: 'Intake & QC Sheet',
    icon: ClipboardList,
  },
  {
    id: 'guardrails',
    label: 'Guardrails & Red-Team',
    breadcrumb: 'Guardrails & Red-Team',
    icon: ShieldCheck,
  },
  {
    id: 'skill',
    label: 'SKILL.md & Brief',
    breadcrumb: 'SKILL.md & Capstone Brief',
    icon: FileCode2,
  },
  {
    id: 'providers',
    label: 'AI Provider Settings',
    breadcrumb: 'AI Provider Settings',
    icon: Settings,
  },
];

export default function App() {
  const [activeView, setActiveView] = useState<WorkspaceView>('studio');
  const [entryStage, setEntryStage] = useState<'welcome' | 'connect' | 'studio'>(() => localStorage.getItem('omnivox_onboarding_complete') === 'yes' ? 'studio' : 'welcome');

  const [activeResult, setActiveResult] = useState<OmniVoxResult | null>(null);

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

  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(CHECKLIST_STORAGE_KEY);

      if (saved) {
        return JSON.parse(saved) as Record<string, boolean>;
      }
    } catch {
      // Default checked per dossier final verification.
    }

    return Object.fromEntries(
      SUBMISSION_CHECKLIST.map((c) => [c.id, true])
    );
  });

  useEffect(() => {
    try {
      localStorage.setItem(QC_STORAGE_KEY, JSON.stringify(qcRows));
    } catch {
      // Ignore storage quota errors.
    }
  }, [qcRows]);

  useEffect(() => {
    try {
      localStorage.setItem(
        CHECKLIST_STORAGE_KEY,
        JSON.stringify(checkedItems)
      );
    } catch {
      // Ignore storage quota errors.
    }
  }, [checkedItems]);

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

  const activeTranscriptContext = useMemo(() => {
    if (
      !activeResult ||
      activeResult.originalSegments.length === 0
    ) {
      return null;
    }

    return activeResult.originalSegments
      .map((s) => `[${s.timestamp}] ${s.speaker}: ${s.text}`)
      .join('\n');
  }, [activeResult]);

  if (entryStage === 'welcome') return <WelcomeScreen onConnect={() => { localStorage.setItem('omnivox_onboarding_complete', 'yes'); setEntryStage('studio'); setActiveView('studio'); }} />;

  if (entryStage === 'connect') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#061D2A] via-[#0B3445] to-[#123F56] px-4 py-8 sm:px-8">
        <div className="mx-auto max-w-5xl">
          <button type="button" onClick={() => setEntryStage('studio')} className="mb-6 text-sm font-semibold text-cyan-200 hover:text-white">← Back to Studio</button>
          <div className="mb-6 rounded-2xl border border-white/10 bg-white/5 p-6 text-white">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-200">Provider settings</p>
            <h1 className="mt-2 text-3xl font-extrabold">Connect a provider</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">Choose a provider, follow the short guide, and save your own key. You can return to your Studio at any time.</p>
          </div>
          <AIProviderSettings onContinue={() => { localStorage.setItem('omnivox_onboarding_complete', 'yes'); setEntryStage('studio'); setActiveView('studio'); }} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden flex flex-col bg-gradient-to-b from-[#DFEEF2] via-[#E6F2F5] to-[#EDF5F8] text-[#062430]">

      <header className="w-full min-h-20 bg-gradient-to-r from-[#C3E5EE] via-[#D4ECF4] to-[#C9E1F6] border-b border-[#8EC0D2] px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3 no-print">
        <OmniVoxLogo variant="banner" />
        <button type="button" onClick={() => setEntryStage('connect')} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#1557C0] px-3 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#11469E] sm:px-5 sm:text-sm">
          <Settings className="h-4 w-4" /> Provider keys
        </button>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-5 sm:px-6 lg:px-8">
        <section className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-3 no-print">
          {[
            { title: 'Voice Studio', description: 'Capture live voice or upload recordings. Transcribe, translate and process.', target: 'omnivox-voice-studio' },
            { title: 'Edit Sync', description: 'Refine transcript segments and synchronise your edits.', target: 'omnivox-edit-sync' },
            { title: 'Ask OmniVox', description: 'Ask grounded questions about a completed transcript.', target: 'omnivox-ask' },
          ].map((card) => (
            <button key={card.target} type="button" onClick={() => (document.getElementById(card.target) ?? document.getElementById('omnivox-voice-studio'))?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="rounded-2xl border border-[#BBD6E0] bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#1557C0] hover:shadow-md sm:p-5">
              <span className="text-base font-bold text-[#062430]">{card.title}</span>
              <span className="mt-2 block text-sm leading-6 text-slate-600">{card.description}</span>
              <span className="mt-3 inline-block text-xs font-bold text-[#1557C0]">Open section →</span>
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
          />
        </div>
      </main>


      </div>

    </div>
  );
}
