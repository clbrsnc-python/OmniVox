import React, { useState } from 'react';
import { Check, Copy, Download, FileCode2, Smartphone } from 'lucide-react';
import {
  PORTABLE_SKILL_MD,
  SIX_BOX_BRIEF,
  SUBMISSION_CHECKLIST,
  TECHNICAL_MITIGATIONS,
} from '../data/dossierData.ts';
import { downloadUtf8File } from '../utils/exporters.ts';

interface PortableSkillHubProps {
  checkedItems: Record<string, boolean>;
  onToggleCheck: (id: string) => void;
}

export const PortableSkillHub: React.FC<PortableSkillHubProps> = ({
  checkedItems,
  onToggleCheck,
}) => {
  const [copiedMode, setCopiedMode] = useState<'skill' | 'phone' | null>(null);

  const handleCopySkill = async () => {
    await navigator.clipboard.writeText(PORTABLE_SKILL_MD);
    setCopiedMode('skill');
    window.setTimeout(() => setCopiedMode(null), 2000);
  };

  const handleCopyPhoneFallback = async () => {
    const phoneNote = PORTABLE_SKILL_MD.replace(/^---[\s\S]*?---\n\n/, '');
    await navigator.clipboard.writeText(phoneNote);
    setCopiedMode('phone');
    window.setTimeout(() => setCopiedMode(null), 2000);
  };

  const completedCount = SUBMISSION_CHECKLIST.filter((c) => checkedItems[c.id]).length;

  return (
    <div className="space-y-6">
      {/* Portable Agent Skill Asset (SKILL.md) */}
      <section className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 bg-[#E7F3F7] border-b border-[#C4DCE4]">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Portable Open Agent Skill Asset (omnivox-assistant/SKILL.md)
            </h2>
            <p className="text-xs text-slate-500">
              Platform-proof UTF-8 RTCF specification replacing deprecated Google Gems (Nov 17 /
              Dec 17, 2026 shutdown).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyPhoneFallback}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-[#F7FBFD] border border-[#BBD6E0] hover:border-slate-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedMode === 'phone' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Phone Note Copied
                </>
              ) : (
                <>
                  <Smartphone className="w-3.5 h-3.5" />
                  Copy Phone Note Fallback
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleCopySkill}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-[#F7FBFD] border border-[#BBD6E0] hover:border-slate-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedMode === 'skill' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Copied UTF-8
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy SKILL.md
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                downloadUtf8File('SKILL.md', PORTABLE_SKILL_MD, 'text/markdown;charset=utf-8')
              }
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1557C0] hover:bg-[#11469E] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download SKILL.md
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="lg:col-span-2 p-4 sm:p-5 bg-slate-50/60 min-w-0">
            <pre className="text-xs font-mono text-slate-800 whitespace-pre-wrap break-words leading-relaxed max-h-96 overflow-y-auto font-bengali">
              {PORTABLE_SKILL_MD}
            </pre>
          </div>
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <FileCode2 className="w-4 h-4 text-[#1557C0]" />
              <span>Deployment Quick-Start</span>
            </div>
            <ol className="space-y-3 text-xs text-slate-700 list-decimal pl-4 leading-relaxed">
              <li>
                Create a lowercase, hyphenated folder named{' '}
                <code className="font-mono text-slate-900 bg-slate-100 px-1 py-0.5 rounded">
                  omnivox-assistant
                </code>{' '}
                and place the downloaded{' '}
                <code className="font-mono text-slate-900 bg-slate-100 px-1 py-0.5 rounded">
                  SKILL.md
                </code>{' '}
                inside (UTF-8 encoding).
              </li>
              <li>
                <strong>Via Gemini Web:</strong> Open{' '}
                <span className="font-mono">gemini.google.com</span> → Customize → Skills → Create
                manually or upload the folder. Keep Activity must be ON.
              </li>
              <li>
                <strong>Media Restriction Rule:</strong> Never put .mp3 or .mp4 files inside the
                Skill folder — attach audio clips dynamically per chat turn.
              </li>
              <li>
                <strong>Phone Note Fallback:</strong> Save the RTCF text in Google Keep / Phone
                Notes and paste above any lecture audio upload or raw transcript.
              </li>
            </ol>
          </div>
        </div>
      </section>

      {/* Section 01: Six-Box Capstone Product Brief */}
      <section className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl overflow-hidden">
        <div className="px-5 py-4 bg-[#E7F3F7] border-b border-[#C4DCE4]">
          <h2 className="text-sm font-semibold text-slate-900">
            01. Six-Box Capstone Product Brief (Session 17 Methodology)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Author: Dr. Joydip Chandra (Barrackpore Rastraguru Surendranath College) · Operating
            Cost: $0.00 Free-Tier Ecosystem
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
          {SIX_BOX_BRIEF.map((item, idx) => (
            <div
              key={item.box}
              className={`p-5 space-y-2 ${idx >= 3 ? 'border-t border-slate-200' : ''}`}
            >
              <div className="text-xs text-[#1557C0] font-semibold">
                {item.box} · {item.title}
              </div>
              <p className="text-[11px] text-slate-500">{item.subtitle}</p>
              <p className="text-xs text-slate-700 leading-relaxed">{item.content}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Section 04: Technical Issues & Architectural Mitigations */}
      <section className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl overflow-hidden">
        <div className="px-5 py-4 bg-[#E7F3F7] border-b border-[#C4DCE4]">
          <h2 className="text-sm font-semibold text-slate-900">
            04. Technical Constraints & Engineering Mitigations
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Transparent free-tier limits, Bengali Unicode orthography protection, and Option C
            synchronous processing.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#C4DCE4] bg-[#E7F3F7] text-[11px] font-semibold text-[#184353]">
                <th className="py-2.5 px-5 whitespace-nowrap">Constraint / Issue</th>
                <th className="py-2.5 px-4">Root Cause & Impact</th>
                <th className="py-2.5 px-5">OmniVox Architectural Mitigation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {TECHNICAL_MITIGATIONS.map((m) => (
                <tr key={m.id} className="align-top">
                  <td className="py-3.5 px-5 font-semibold text-slate-900 w-1/4">{m.issue}</td>
                  <td className="py-3.5 px-4 text-slate-600 leading-relaxed w-3/8">{m.cause}</td>
                  <td className="py-3.5 px-5 text-slate-800 leading-relaxed w-3/8 font-bengali">
                    {m.mitigation}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 06: Final Capstone Submission Verification Checklist */}
      <section className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 bg-[#E7F3F7] border-b border-[#C4DCE4]">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              06. Capstone Submission Verification Checklist (Sessions 21–24)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Adda247 Skills — GenAI Foundation in Bangla · Final Certification Showcase
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-[#1557C0] tabular-nums">
            {completedCount} / {SUBMISSION_CHECKLIST.length} Verified
          </span>
        </div>
        <div className="divide-y divide-slate-200">
          {SUBMISSION_CHECKLIST.map((item) => {
            const checked = Boolean(checkedItems[item.id]);
            return (
              <label
                key={item.id}
                className="flex items-start gap-3 px-5 py-3.5 hover:bg-slate-50/70 transition-colors cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleCheck(item.id)}
                  className="mt-0.5 w-4 h-4 accent-[#1557C0] rounded cursor-pointer"
                />
                <div className="space-y-0.5">
                  <p
                    className={`text-xs font-medium ${
                      checked ? 'text-slate-500 line-through' : 'text-slate-900'
                    }`}
                  >
                    {item.label}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {item.milestone}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
      </section>
    </div>
  );
};
