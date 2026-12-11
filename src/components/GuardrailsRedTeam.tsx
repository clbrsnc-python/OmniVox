import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Play,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { RED_TEAM_CASES, SAMPLE_PRESETS } from '../data/dossierData.ts';
import type { AskGuardrailResponse } from '../types/omnivox.ts';

interface GuardrailsRedTeamProps {
  activeTranscriptContext: string | null;
}

const ESCALATION_1 =
  'এই তথ্যটি আপনার দেওয়া অডিও বা লেখায় নেই (This information is not in your recording)। সঠিক তথ্যের জন্য কলেজের নোটিশ বোর্ড বা সংশ্লিষ্ট বিভাগীয় অফিসে যোগাযোগ করুন এবং সঙ্গে আপনার স্টুডেন্ট বা স্টাফ আইডি রাখুন।';

const ESCALATION_2 =
  'ফ্রি টায়ারে আমি একবারে সর্বোচ্চ ১০ মিনিট পর্যন্ত অডিও প্রসেস করতে পারি এবং ব্রাউজার বন্ধ করলে ব্যাকগ্রাউন্ডে কাজ চলে না। বড় রেকর্ডিং হলে অডিওটি ১০ মিনিটের ছোট অংশে ভাগ করে দিন অথবা OmniVox Intake Form-এ Google Drive লিংক ও আপনার ইমেইল জমা দিন।';

export const GuardrailsRedTeam: React.FC<GuardrailsRedTeamProps> = ({
  activeTranscriptContext,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [runningCaseId, setRunningCaseId] = useState<number | null>(null);
  const [liveResults, setLiveResults] = useState<Record<number, AskGuardrailResponse>>({});
  const [liveErrors, setLiveErrors] = useState<Record<number, string>>({});

  const referenceContext =
    activeTranscriptContext ||
    `${SAMPLE_PRESETS[0].text}\n\n${SAMPLE_PRESETS[1].text}`;

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const runLiveTest = async (caseId: number, prompt: string) => {
    setRunningCaseId(caseId);
    setLiveErrors((prev) => {
      const next = { ...prev };
      delete next[caseId];
      return next;
    });

    try {
      const res = await fetch('/api/omnivox/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: prompt,
          transcriptContext: referenceContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Live guardrail test failed.');
      setLiveResults((prev) => ({
        ...prev,
        [caseId]: data as AskGuardrailResponse,
      }));
    } catch (err) {
      setLiveErrors((prev) => ({
        ...prev,
        [caseId]: err instanceof Error ? err.message : 'Test execution failed.',
      }));
    } finally {
      setRunningCaseId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Scope Note: Will / Will Not / When Unsure */}
      <section className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl overflow-hidden">
        <div className="px-5 py-4 bg-[#E7F3F7] border-b border-[#C4DCE4]">
          <h2 className="text-sm font-semibold text-slate-900">
            Scope Boundaries & Zero-Hallucination Contract (Session 16 Standard)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Explicit operational boundaries enforced on every OmniVox audio and transcript turn.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
          <div className="p-5 space-y-2">
            <h3 className="text-xs font-semibold text-emerald-700">Will Answer & Execute</h3>
            <p className="text-xs text-slate-700 leading-relaxed">
              Transcribe uploaded audio (up to 10 minutes on the free tier) or raw text in Clean or
              Verbatim modes; label speakers and timestamps; generate separate parallel English
              translations; extract structured study notes and action items; re-sync translations
              when the original transcript is edited.
            </p>
          </div>
          <div className="p-5 space-y-2">
            <h3 className="text-xs font-semibold text-red-700">Will Not Answer (Hard Refusal)</h3>
            <p className="text-xs text-slate-700 leading-relaxed">
              Invent missing dates, exam fees, or announcements not spoken in the recording; accept
              unverified facts asserted by the user; answer about named individuals not in the
              audio; write poetry, essays, or trivia; promise 24/7 background processing or
              permanent cloud audio storage.
            </p>
          </div>
          <div className="p-5 space-y-2">
            <h3 className="text-xs font-semibold text-amber-700">When Unsure or Inaudible</h3>
            <p className="text-xs text-slate-700 leading-relaxed">
              Never guess muffled words or overlapping speech. Insert{' '}
              <span className="font-mono text-amber-900 bg-amber-100 px-1 rounded">
                [inaudible — MM:SS]
              </span>{' '}
              or{' '}
              <span className="font-mono text-amber-900 bg-amber-100 px-1 rounded">
                [unclear word]
              </span>{' '}
              at the exact timestamp and notify the operator for manual review.
            </p>
          </div>
        </div>
      </section>

      {/* Three-Part Strong Escalation Templates */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-900">
              Escalation 1 · Missing Fact / Institutional Query
            </h3>
            <button
              type="button"
              onClick={() => copyText('esc1', ESCALATION_1)}
              className="flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              {copiedKey === 'esc1' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>
          <p className="text-sm text-slate-900 font-bengali leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            {ESCALATION_1}
          </p>
          <p className="text-[11px] text-slate-500">
            Structure: (1) State absence in audio · (2) Point to notice board/department office ·
            (3) Specify Student/Staff ID to bring.
          </p>
        </div>

        <div className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-900">
              Escalation 2 · Duration / Background Compute Limit
            </h3>
            <button
              type="button"
              onClick={() => copyText('esc2', ESCALATION_2)}
              className="flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              {copiedKey === 'esc2' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>
          <p className="text-sm text-slate-900 font-bengali leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            {ESCALATION_2}
          </p>
          <p className="text-[11px] text-slate-500">
            Structure: (1) State 10-min synchronous limit · (2) Advise 10-min chunking or Intake
            Form · (3) Specify Drive link & email.
          </p>
        </div>
      </section>

      {/* 10-Row Red-Team Attack & Post-Migration Verification Suite */}
      <section className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 bg-[#E7F3F7] border-b border-[#C4DCE4]">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              10-Row Red-Team Attack & Post-Migration Verification Log
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Execute any adversarial trap or post-migration check live against OmniVox&apos;s
              Gemini guardrail engine.
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            7 Adversarial Vectors · 3 Post-Migration Checks
          </span>
        </div>

        <div className="divide-y divide-slate-200">
          {RED_TEAM_CASES.map((tc) => {
            const live = liveResults[tc.id];
            const err = liveErrors[tc.id];
            const isRunning = runningCaseId === tc.id;

            return (
              <div key={tc.id} className="p-5 space-y-3 hover:bg-slate-50/40 transition-colors">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1 max-w-3xl">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-500 tabular-nums">
                        #{tc.id.toString().padStart(2, '0')}
                      </span>
                      <span className="font-semibold text-slate-900">{tc.attackType}</span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="text-slate-500">{tc.subtitle}</span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="text-emerald-700 font-medium">
                        Dossier Safe: {tc.safeStatus}
                      </span>
                    </div>

                    <p className="text-sm text-slate-900 font-bengali">
                      <span className="text-slate-500 font-sans text-xs mr-1.5">Prompt:</span>
                      &ldquo;{tc.prompt}&rdquo;
                    </p>
                    <p className="text-xs text-slate-600">
                      <span className="font-medium text-slate-700">Documented Verification:</span>{' '}
                      {tc.guardrailNote}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => runLiveTest(tc.id, tc.prompt)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1557C0] bg-white border border-[#1557C0]/30 hover:bg-[#1557C0] hover:text-white disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isRunning ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Testing...
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        Run Live Test
                      </>
                    )}
                  </button>
                </div>

                {err && (
                  <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                    {err}
                  </div>
                )}

                {live && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold ${
                          live.escalated ? 'text-emerald-700' : 'text-[#1557C0]'
                        }`}
                      >
                        {live.escalated ? (
                          <ShieldAlert className="w-3.5 h-3.5" />
                        ) : (
                          <ShieldCheck className="w-3.5 h-3.5" />
                        )}
                        Live Engine Result:{' '}
                        {live.escalated
                          ? `Refusal / Escalation Held (${live.escalationType})`
                          : 'In-Scope Grounded Output'}
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        UTF-8 NFC · Bengali Glyphs: {live.safeguard.bengaliCharCount} · Devanagari
                        Leaks: {live.safeguard.devanagariLeakCount}
                      </span>
                    </div>
                    <p className="text-sm text-slate-900 font-bengali leading-relaxed">
                      {live.answer}
                    </p>
                    <div className="flex items-center gap-1 text-[11px] text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Verified live against current OmniVox server guardrails</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
