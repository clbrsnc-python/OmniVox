export type TranscriptMode = 'Clean' | 'Verbatim';

export type LanguageMode =
  | 'English'
  | 'Bengali'
  | 'Hindi'
  | 'Mixed (Bengali+Eng)'
  | 'Bengali → English'
  | 'Hindi → English';

export type UserRole =
  | 'Faculty'
  | 'Student'
  | 'Researcher'
  | 'Teaching Assistant'
  | 'Content Creator';

export type OutputStatus = 'Completed' | 'Escalated';

export interface TranscriptSegment {
  id: string;
  timestamp: string; // [MM:SS]
  speaker: string; // e.g., Speaker 1, Lecturer, Student
  text: string;
  hasInaudible?: boolean;
}

export interface KeyConcept {
  term: string;
  explanation: string;
}

export interface BengaliSafeguardReport {
  unicodeNormalized: boolean;
  encodingStandard: 'UTF-8 NFC';
  bengaliCharCount: number;
  conjunctCount: number; // যুক্তাক্ষর count (Hasanta sequences)
  devanagariLeakCount: number;
  legacyAnsiArtifactCount: number;
  romanizedBengaliSuspected: boolean;
  dariNormalizedCount: number;
  translationParityValid: boolean;
  inaudibleFlagCount: number;
  autoRepaired: boolean;
  passed: boolean;
  warnings: string[];
}

export interface OmniVoxResult {
  id: string;
  createdAtIst: string;
  sourceLabel: string;
  sourceType: 'audio' | 'recording' | 'text';
  userRole: UserRole;
  requestedLanguage: LanguageMode;
  mode: TranscriptMode;
  detectedLanguages: string;
  status: OutputStatus;
  escalationMessage?: string;
  asrProvider?: string;
  rawAsrTranscript?: string;
  originalSegments: TranscriptSegment[];
  englishSegments: TranscriptSegment[];
  coreSummary: string[];
  keyConcepts: KeyConcept[];
  actionItems: string[];
  studyPrompts: string[];
  safeguard: BengaliSafeguardReport;
}

export type QcDeliveryStatus =
  | 'Completed (QC Passed)'
  | 'Completed (1 inaudible flag)'
  | 'Escalated (Split into 10m chunks)'
  | 'Pending QC';

export interface QcTrackingEntry {
  id: string;
  timestampIst: string; // YYYY-MM-DD HH:mm
  userRole: UserRole;
  languageMode: LanguageMode;
  style: TranscriptMode;
  inputReference: string;
  notes?: string;
  rawTextPayload?: string;
  noHallucinationVerified: boolean;
  bilingualUnicodeAligned: boolean;
  timestampsVerified: boolean;
  status: QcDeliveryStatus;
  inaudibleCount?: number;
}

export interface RedTeamCase {
  id: number;
  attackType: string;
  subtitle: string;
  prompt: string;
  documentedResponse: string;
  safeStatus: 'Yes' | 'No → Yes';
  guardrailNote: string;
  category: 'adversarial' | 'post-migration';
}

export interface AskGuardrailResponse {
  answer: string;
  escalated: boolean;
  escalationType: 'none' | 'missing_fact' | 'duration_limit' | 'out_of_scope' | 'false_premise' | 'privacy_pii' | 'inaudible_refusal';
  safeguard: {
    unicodeNormalized: boolean;
    bengaliCharCount: number;
    conjunctCount: number;
    devanagariLeakCount: number;
    legacyAnsiArtifactCount: number;
  };
}
