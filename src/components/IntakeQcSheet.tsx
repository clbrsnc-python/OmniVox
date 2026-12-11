import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type {
  LanguageMode,
  QcDeliveryStatus,
  QcTrackingEntry,
  TranscriptMode,
  UserRole,
} from '../types/omnivox.ts';
import { exportQcSheetAsCsv } from '../utils/exporters.ts';

interface IntakeQcSheetProps {
  rows: QcTrackingEntry[];
  onAddRow: (entry: QcTrackingEntry) => void;
  onUpdateRow: (id: string, patch: Partial<QcTrackingEntry>) => void;
  onDeleteRow: (id: string) => void;
  onOpenInStudio: (entry: QcTrackingEntry) => void;
}

type StatusFilter = 'all' | 'passed' | 'inaudible' | 'escalated' | 'pending';

function nowIstString(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(new Date());
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}`;
}

export const IntakeQcSheet: React.FC<IntakeQcSheetProps> = ({
  rows,
  onAddRow,
  onUpdateRow,
  onDeleteRow,
  onOpenInStudio,
}) => {
  const [showForm, setShowForm] = useState<boolean>(true);
  const [role, setRole] = useState<UserRole>('Faculty');
  const [languageMode, setLanguageMode] = useState<LanguageMode>('Mixed (Bengali+Eng)');
  const [style, setStyle] = useState<TranscriptMode>('Clean');
  const [inputReference, setInputReference] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [rawTextPayload, setRawTextPayload] = useState<string>('');

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const handleSubmitIntake = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputReference.trim()) return;

    const isLongFile = /(2hr|2_hr|full_lecture|120m|90m)/i.test(inputReference);
    const status: QcDeliveryStatus = isLongFile
      ? 'Escalated (Split into 10m chunks)'
      : 'Pending QC';

    const newEntry: QcTrackingEntry = {
      id: `qc-${Date.now()}`,
      timestampIst: nowIstString(),
      userRole: role,
      languageMode,
      style,
      inputReference: inputReference.trim(),
      notes: notes.trim() || undefined,
      rawTextPayload: rawTextPayload.trim() || undefined,
      noHallucinationVerified: false,
      bilingualUnicodeAligned: false,
      timestampsVerified: false,
      status,
      inaudibleCount: 0,
    };

    onAddRow(newEntry);
    setInputReference('');
    setNotes('');
    setRawTextPayload('');
  };

  const toggleQcCheck = (
    row: QcTrackingEntry,
    field: 'noHallucinationVerified' | 'bilingualUnicodeAligned' | 'timestampsVerified'
  ) => {
    const next = {
      noHallucinationVerified:
        field === 'noHallucinationVerified'
          ? !row.noHallucinationVerified
          : row.noHallucinationVerified,
      bilingualUnicodeAligned:
        field === 'bilingualUnicodeAligned'
          ? !row.bilingualUnicodeAligned
          : row.bilingualUnicodeAligned,
      timestampsVerified:
        field === 'timestampsVerified' ? !row.timestampsVerified : row.timestampsVerified,
    };

    let nextStatus = row.status;
    if (row.status !== 'Escalated (Split into 10m chunks)') {
      if (
        next.noHallucinationVerified &&
        next.bilingualUnicodeAligned &&
        next.timestampsVerified
      ) {
        nextStatus =
          (row.inaudibleCount ?? 0) > 0
            ? 'Completed (1 inaudible flag)'
            : 'Completed (QC Passed)';
      } else {
        nextStatus = 'Pending QC';
      }
    }

    onUpdateRow(row.id, { ...next, status: nextStatus });
  };

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      if (statusFilter === 'passed' && row.status !== 'Completed (QC Passed)') return false;
      if (statusFilter === 'inaudible' && row.status !== 'Completed (1 inaudible flag)')
        return false;
      if (statusFilter === 'escalated' && row.status !== 'Escalated (Split into 10m chunks)')
        return false;
      if (statusFilter === 'pending' && row.status !== 'Pending QC') return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          row.inputReference.toLowerCase().includes(q) ||
          row.userRole.toLowerCase().includes(q) ||
          row.languageMode.toLowerCase().includes(q) ||
          (row.notes ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rows, statusFilter, searchQuery]);

  const counts = useMemo(() => {
    return {
      total: rows.length,
      passed: rows.filter((r) => r.status === 'Completed (QC Passed)').length,
      inaudible: rows.filter((r) => r.status === 'Completed (1 inaudible flag)').length,
      escalated: rows.filter((r) => r.status === 'Escalated (Split into 10m chunks)').length,
      pending: rows.filter((r) => r.status === 'Pending QC').length,
    };
  }, [rows]);

  const renderStatus = (status: QcDeliveryStatus) => {
    if (status === 'Completed (QC Passed)') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          {status}
        </span>
      );
    }
    if (status === 'Completed (1 inaudible flag)') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          {status}
        </span>
      );
    }
    if (status === 'Escalated (Split into 10m chunks)') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          {status}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        {status}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl px-4 py-3.5">
          <p className="text-xs text-slate-500">Total Logged Clips</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {counts.total}
          </p>
        </div>
        <div className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl px-4 py-3.5">
          <p className="text-xs text-slate-500">QC Passed (3/3 Checks)</p>
          <p className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
            {counts.passed}
          </p>
        </div>
        <div className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl px-4 py-3.5">
          <p className="text-xs text-slate-500">Inaudible Review Flags</p>
          <p className="text-2xl font-bold text-amber-700 font-mono tabular-nums mt-1">
            {counts.inaudible}
          </p>
        </div>
        <div className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl px-4 py-3.5">
          <p className="text-xs text-slate-500">Escalated (&gt;10m Split)</p>
          <p className="text-2xl font-bold text-red-700 font-mono tabular-nums mt-1">
            {counts.escalated}
          </p>
        </div>
      </div>

      {/* Section 5.2: 5-Field Structured Intake Form */}
      <section className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#E7F3F7] border-b border-[#C4DCE4]">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              5-Field Mobile Intake Form (Stage 2 Pipeline)
            </h2>
            <p className="text-xs text-slate-500">
              Log new lecture recordings or raw notes into the IST-timestamped QC Sheet.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="text-xs font-medium text-[#1557C0] hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            {showForm ? 'Collapse Form' : 'New Intake Entry'}
          </button>
        </div>

        {showForm && (
          <form onSubmit={handleSubmitIntake} className="p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">1. User Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full text-xs text-slate-900 bg-[#F7FBFD] border border-[#BBD6E0] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1557C0]"
                >
                  <option value="Faculty">Faculty</option>
                  <option value="Student">Student</option>
                  <option value="Researcher">Researcher</option>
                  <option value="Teaching Assistant">Teaching Assistant</option>
                  <option value="Content Creator">Content Creator</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  2. Language Mode
                </label>
                <select
                  value={languageMode}
                  onChange={(e) => setLanguageMode(e.target.value as LanguageMode)}
                  className="w-full text-xs text-slate-900 bg-[#F7FBFD] border border-[#BBD6E0] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1557C0]"
                >
                  <option value="Mixed (Bengali+Eng)">Mixed (Bengali+Eng)</option>
                  <option value="Bengali → English">Bengali → English</option>
                  <option value="English">English</option>
                  <option value="Hindi → English">Hindi → English</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  3. Transcript Style
                </label>
                <select
                  value={style}
                  onChange={(e) => setStyle(e.target.value as TranscriptMode)}
                  className="w-full text-xs text-slate-900 bg-[#F7FBFD] border border-[#BBD6E0] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1557C0]"
                >
                  <option value="Clean">Clean (Remove fillers)</option>
                  <option value="Verbatim">Verbatim (Keep every utterance)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  4. Audio File Name or Google Drive Link
                </label>
                <input
                  type="text"
                  required
                  value={inputReference}
                  onChange={(e) => setInputReference(e.target.value)}
                  placeholder="e.g. LIS_Cataloging_Part2.m4a or Drive URL"
                  className="w-full text-xs font-mono text-slate-900 bg-[#F7FBFD] border border-[#BBD6E0] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1557C0]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  5. Context Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Semester III classroom lecture, two speakers"
                  className="w-full text-xs text-slate-900 font-bengali bg-[#F7FBFD] border border-[#BBD6E0] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1557C0]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                Optional Raw Text Snippet (Enables 1-click processing in Voice Studio)
              </label>
              <textarea
                rows={2}
                value={rawTextPayload}
                onChange={(e) => setRawTextPayload(e.target.value)}
                placeholder="ঐচ্ছিক: কাঁচা বাংলা বা মিশ্র ট্রান্সক্রিপ্ট এখানে দিতে পারেন..."
                className="w-full text-xs text-slate-900 font-bengali bg-[#F7FBFD] border border-[#BBD6E0] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1557C0]"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1557C0] hover:bg-[#11469E] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Submit to QC Tracking Sheet
              </button>
            </div>
          </form>
        )}
      </section>

      {/* QC Tracking Sheet Data Grid */}
      <section className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-[#E7F3F7] border-b border-[#C4DCE4]">
          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto min-w-0">
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by file, role, language..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg w-full focus:outline-none focus:bg-white focus:border-[#1557C0]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#D8EBF1] rounded-lg max-w-full overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'passed', label: 'QC Passed' },
                  { id: 'inaudible', label: 'Inaudible Flag' },
                  { id: 'escalated', label: 'Escalated' },
                  { id: 'pending', label: 'Pending' },
                ] as Array<{ id: StatusFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => exportQcSheetAsCsv(rows)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-[#F7FBFD] border border-[#BBD6E0] hover:border-slate-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV (Google Sheets)
          </button>
        </div>

        {filteredRows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-800">No matching QC entries found</p>
            <p className="text-xs text-slate-500">
              Adjust your search filter or submit a new lecture intake entry above.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#C4DCE4] bg-[#E7F3F7] text-[11px] font-semibold text-[#184353]">
                  <th className="py-2.5 px-4 whitespace-nowrap">Timestamp (IST)</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Role</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Language / Style</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Audio / Input Reference</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-center">No Hallucination</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-center">Unicode Aligned</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-center">Timestamps</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">QC & Delivery Status</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                      {row.timestampIst}
                    </td>
                    <td className="py-3 px-3 text-slate-800 font-medium whitespace-nowrap">
                      {row.userRole}
                    </td>
                    <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                      {row.languageMode} <span aria-hidden="true">·</span> {row.style}
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-mono text-slate-900 font-medium">{row.inputReference}</p>
                      {row.notes && (
                        <p className="text-[11px] text-slate-500 font-bengali mt-0.5 max-w-xs truncate">
                          {row.notes}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={row.noHallucinationVerified}
                        onChange={() => toggleQcCheck(row, 'noHallucinationVerified')}
                        aria-label={`No hallucination verified for ${row.inputReference}`}
                        className="w-4 h-4 accent-[#1557C0] rounded cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={row.bilingualUnicodeAligned}
                        onChange={() => toggleQcCheck(row, 'bilingualUnicodeAligned')}
                        aria-label={`Bilingual Unicode aligned for ${row.inputReference}`}
                        className="w-4 h-4 accent-[#1557C0] rounded cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={row.timestampsVerified}
                        onChange={() => toggleQcCheck(row, 'timestampsVerified')}
                        aria-label={`Timestamps verified for ${row.inputReference}`}
                        className="w-4 h-4 accent-[#1557C0] rounded cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3">{renderStatus(row.status)}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {row.rawTextPayload && (
                          <button
                            type="button"
                            onClick={() => onOpenInStudio(row)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#1557C0] hover:underline cursor-pointer"
                          >
                            Studio
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteRow(row.id)}
                          title="Delete row"
                          aria-label={`Delete ${row.inputReference}`}
                          className="text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
