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
  const [entryStage, setEntryStage] = useState<'welcome' | 'connect' | 'studio'>(() => localStorage.getItem('omnivox_onboarding_complete') === 'yes' ? 'connect' : 'welcome');
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);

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

  const currentNav =
    NAV_ITEMS.find((n) => n.id === activeView) ?? NAV_ITEMS[0];

  const handleSelectNav = (id: WorkspaceView) => {
    setActiveView(id);
    setMobileNavOpen(false);
  };

  if (entryStage === 'welcome') return <WelcomeScreen onConnect={() => setEntryStage('connect')} />;

  if (entryStage === 'connect') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#061D2A] via-[#0B3445] to-[#123F56] px-4 py-8 sm:px-8">
        <div className="mx-auto max-w-5xl">
          <button type="button" onClick={() => setEntryStage('welcome')} className="mb-6 text-sm font-semibold text-cyan-200 hover:text-white">← Back to welcome</button>
          <div className="mb-6 rounded-2xl border border-white/10 bg-white/5 p-6 text-white">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-200">Step 1 · Connect your AI</p>
            <h1 className="mt-2 text-3xl font-extrabold">Bring your preferred AI agent</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">Choose a provider, follow its quick guide to get an API key, then verify and save it. You can connect more than one provider.</p>
          </div>
          <AIProviderSettings onContinue={() => { localStorage.setItem('omnivox_onboarding_complete', 'yes'); setEntryStage('studio'); setActiveView('studio'); }} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden flex flex-col bg-gradient-to-b from-[#DFEEF2] via-[#E6F2F5] to-[#EDF5F8] text-[#062430]">

      {/* Header Banner */}
      <header className="w-full min-h-[108px] sm:h-32 bg-gradient-to-r from-[#C3E5EE] via-[#D4ECF4] to-[#C9E1F6] border-b border-[#8EC0D2] px-3 sm:px-6 lg:px-8 py-3 sm:py-0 flex items-center justify-between gap-2 sm:gap-6 no-print">

        <div className="flex items-center gap-2 sm:gap-3 min-w-0">

          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation menu"
            className="lg:hidden p-2 -ml-1 text-[#062430] hover:text-[#1557C0] cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>

          <OmniVoxLogo variant="banner" />

        </div>

        <div className="flex items-center gap-3 sm:gap-6 shrink-0">

          <div className="hidden md:flex items-center gap-2 text-sm text-[#245061]">

            <span>Workspace</span>

            <span className="text-[#0E8FA3]" aria-hidden="true">
              /
            </span>

            <h1 className="font-semibold text-[#062430] whitespace-nowrap">
              {currentNav.breadcrumb}
            </h1>

          </div>

          <button
            type="button"
            onClick={() =>
              downloadUtf8File(
                'SKILL.md',
                PORTABLE_SKILL_MD,
                'text/markdown;charset=utf-8'
              )
            }
            aria-label="Download SKILL.md"
            title="Download SKILL.md"
            className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs font-semibold text-white bg-[#1557C0] hover:bg-[#11469E] shadow-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >

            <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#7AEBF5]" />

            <span className="hidden sm:inline">
              Download SKILL.md
            </span>

          </button>

        </div>

      </header>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden no-print">

          <div
            className="fixed inset-0 bg-[#062430]/60"
            onClick={() => setMobileNavOpen(false)}
          />

          <aside className="relative z-50 w-72 max-w-[82vw] h-full bg-[#062430] text-white border-r border-[#0F3C4E] flex flex-col">

            <div className="h-20 flex items-center justify-between px-4 border-b border-[#0F3C4E]">

              <OmniVoxLogo variant="compact" />

              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
                className="p-1.5 text-[#B8D8DF] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

            </div>

            <nav className="flex-1 px-3 py-4 space-y-1">

              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#1557C0] text-white'
                        : 'text-[#B8D8DF] hover:bg-[#0C3546] hover:text-white'
                    }`}
                  >

                    <Icon className="w-4 h-4 shrink-0" />

                    <span>{item.label}</span>

                  </button>
                );
              })}

            </nav>

          </aside>

        </div>
      )}

      {/* Main Body Layout */}
      <div className="flex-1 flex min-w-0">

        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-64 shrink-0 bg-[#D1E7EE] border-r border-[#B2D3DE] no-print">

          <nav
            className="flex-1 px-3 py-5 space-y-1"
            aria-label="OmniVox sections"
          >

            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#062430] text-white shadow-xs'
                      : 'text-[#184353] hover:bg-[#C0DCE6] hover:text-[#062430]'
                  }`}
                >

                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active
                        ? 'text-[#4CE0EC]'
                        : 'text-[#1557C0]'
                    }`}
                  />

                  <span>{item.label}</span>

                </button>
              );
            })}

          </nav>

          <div className="p-4 border-t border-[#B2D3DE] bg-[#C7E0E9]/60 space-y-1 text-[11px] text-[#2B5666]">

            <p className="font-semibold text-[#062430]">
              Every Word into Work
            </p>

            <p>Dr. Joydip Chandra · BRSC</p>

            <p>Bengali–English UTF-8 Standard</p>

          </div>

        </aside>

        {/* Active Viewport */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 min-w-0">

          {/* Three primary Studio entry cards */}
          {activeView === 'studio' && (
            <section className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-3 no-print">
              {[
                { title: 'Voice Studio', description: 'Transcribe recordings, process text and translate content.', target: 'omnivox-voice-studio' },
                { title: 'Edit Sync', description: 'Refine transcript segments and synchronise your edits.', target: 'omnivox-edit-sync' },
                { title: 'Ask OmniVox', description: 'Ask grounded questions about a completed transcript.', target: 'omnivox-ask' },
              ].map((card) => (
                <button key={card.target} type="button" onClick={() => (document.getElementById(card.target) ?? document.getElementById('omnivox-voice-studio'))?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="rounded-2xl border border-[#BBD6E0] bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#1557C0] hover:shadow-md">
                  <span className="text-base font-bold text-[#062430]">{card.title}</span>
                  <span className="mt-2 block text-sm leading-6 text-slate-600">{card.description}</span>
                  <span className="mt-4 inline-block text-xs font-bold text-[#1557C0]">Open section →</span>
                </button>
              ))}
            </section>
          )}

          {/* Voice Studio */}
          {activeView === 'studio' && (
            <div id="omnivox-voice-studio"><VoiceStudio
              result={activeResult}
              onResultChange={setActiveResult}
              onLogToQc={handleLogResultToQc}
              prefillInput={studioPrefill}
              onPrefillConsumed={() => setStudioPrefill(null)}
            /></div>
          )}

          {/* Intake & QC Sheet */}
          {activeView === 'intake' && (
            <IntakeQcSheet
              rows={qcRows}
              onAddRow={(entry) =>
                setQcRows((prev) => [entry, ...prev])
              }
              onUpdateRow={(id, patch) =>
                setQcRows((prev) =>
                  prev.map((r) =>
                    r.id === id ? { ...r, ...patch } : r
                  )
                )
              }
              onDeleteRow={(id) =>
                setQcRows((prev) =>
                  prev.filter((r) => r.id !== id)
                )
              }
              onOpenInStudio={(entry) => {
                if (!entry.rawTextPayload) return;

                setStudioPrefill({
                  text: entry.rawTextPayload,
                  role: entry.userRole,
                  languageMode: entry.languageMode,
                  mode: entry.style,
                  sourceLabel: entry.inputReference,
                });

                setActiveView('studio');
              }}
            />
          )}

          {/* Guardrails & Red-Team */}
          {activeView === 'guardrails' && (
            <GuardrailsRedTeam
              activeTranscriptContext={activeTranscriptContext}
            />
          )}

          {/* SKILL.md & Brief */}
          {activeView === 'skill' && (
            <PortableSkillHub
              checkedItems={checkedItems}
              onToggleCheck={(id) =>
                setCheckedItems((prev) => ({
                  ...prev,
                  [id]: !prev[id],
                }))
              }
            />
          )}

          {/* AI Provider Settings - New Independent Section */}
          {activeView === 'providers' && (
            <AIProviderSettings />
          )}

        </main>

      </div>

    </div>
  );
}
