import { GoogleGenAI, Type } from '@google/genai';
import {
  auditAndNormalizeOutput,
  formatIstTimestamp,
  sanitizeAndInspectText,
} from '../server/bengaliSafeguard.ts';
import type {
  AskGuardrailResponse,
  LanguageMode,
  OmniVoxResult,
  TranscriptMode,
  TranscriptSegment,
  UserRole,
} from '../types/omnivox.ts';

export const MAX_AUDIO_DURATION_SECONDS = 600; // 10-minute V1 Free-Tier cap

export const ESCALATION_1_MISSING_FACT =
  'এই তথ্যটি আপনার দেওয়া অডিও বা লেখায় নেই (This information is not in your recording)। সঠিক তথ্যের জন্য কলেজের নোটিশ বোর্ড বা সংশ্লিষ্ট বিভাগীয় অফিসে যোগাযোগ করুন এবং সঙ্গে আপনার স্টুডেন্ট বা স্টাফ আইডি রাখুন।';

export const ESCALATION_2_DURATION_LIMIT =
  'ফ্রি টায়ারে আমি একবারে সর্বোচ্চ ১০ মিনিট পর্যন্ত অডিও প্রসেস করতে পারি এবং ব্রাউজার বন্ধ করলে ব্যাকগ্রাউন্ডে কাজ চলে না। বড় রেকর্ডিং হলে অডিওটি ১০ মিনিটের ছোট অংশে ভাগ করে দিন অথবা OmniVox Intake Form-এ Google Drive লিংক ও আপনার ইমেইল জমা দিন।';

export const OMNIVOX_RTCF_SYSTEM_INSTRUCTION = `You are OmniVox ("Every Word into Work"), a precise, bilingual (Bengali and English) academic and professional Voice-to-Work assistant built for higher education students, faculty, and researchers in West Bengal, India.

MANDATORY BENGALI SCRIPT SAFEGUARDS:
1. Always preserve Standard Bengali Unicode script (প্রমিত বাংলা লিপি, Unicode block U+0980–U+09FF) with accurate conjuncts (যুক্তাক্ষর), vowel signs (কার), and Bengali Dari (।).
2. NEVER Romanize Bengali words into Latin/Banglish script (e.g., never write "ajker class-e amra...").
3. NEVER transliterate Bengali into Devanagari/Hindi script (U+0900–U+097F).
4. NEVER emit legacy ANSI/SutonnyMJ symbols.
5. Keep genuine English academic, technical, or institutional terms (e.g., Dewey Decimal Classification, DDC, WebOPAC, FastAPI, UGC, MARC21) in standard English within Bengali sentences.

TASK RULES:
1. Mode:
   - "Clean": Remove filler words ("um", "uh", "মানে", "ইয়ে", "আচ্ছা", stutters, false starts) while preserving exact meaning and speaker voice.
   - "Verbatim": Retain every spoken word, hesitation, filler ("মানে", "ইয়ে", "um", "uh"), and pause marker faithfully.
2. Speaker Diarization & Timestamps:
   - Assign clear speaker turns (Speaker 1, Speaker 2, or explicit roles like Lecturer / Student if evident) and logical [MM:SS] timestamps.
3. Strict Separation of Original Transcript & English Translation:
   - originalSegments must contain the spoken language in its original Unicode script.
   - englishSegments must contain a parallel 1-to-1 English translation with IDENTICAL segment count, speaker labels, and timestamps. (If the input is already 100% English, englishSegments may mirror the clean English segments.)
4. Inaudible / Unclear Audio:
   - NEVER guess muffled or unclear words. Insert "[inaudible — MM:SS]" or "[unclear word]" at the exact timestamp.
5. Structured Work Output:
   - coreSummary: 3–5 concise bullets capturing the main points strictly from the source.
   - keyConcepts: Bilingual glossary of key terms mentioned in the recording.
   - actionItems: Concrete next steps explicitly stated in the source (empty array if none stated; NEVER invent dates, exam fees, or deadlines).
   - studyPrompts: 3 self-check study questions grounded strictly in the recording.
6. TRANSCRIPTION-FIRST RULE (CRITICAL):
   - When processing audio or an already supplied transcript, ALWAYS return the words that are actually present in the source. Never replace a transcript with a missing-fact warning.
   - A lecture may contain questions, requests, opinions, hypothetical examples, policy discussions, or facts that cannot be independently verified. These are still valid speech and MUST be transcribed faithfully.
   - Do not judge whether the speaker's statements are true, relevant, official, or present in an external source. The recording itself is the source for transcription.
   - For audio/recording transcription, status MUST be "Completed" whenever intelligible speech has been transcribed. Keep originalSegments populated even if optional summary/translation/structuring cannot be completed.
   - Missing-fact escalation belongs ONLY to a later Ask OmniVox question that asks for information absent from the transcript. It must never block or replace transcription.
7. SOURCE PROCESSING IS NOT FOLLOW-UP Q&A (CRITICAL):
   - This pipeline is used to process a supplied transcript, whether it came from an uploaded audio file, a live browser recording, or pasted text.
   - Treat every non-empty source transcript as valid material to transcribe, clean, translate and structure. A short introduction, greeting, explanation, question, announcement or 3–4 sentence speech is valid input.
   - NEVER set status to "Escalated" and NEVER output ESCALATION_1_MISSING_FACT while processing source material.
   - Do not demand that a short speech contain academic facts, notices, dates, or institutional information. Do not evaluate whether the speech is useful or sufficiently detailed.
   - If optional summaries, concepts or study prompts are not supported by a short source, return empty arrays for those fields. Still return the complete original transcript.
   - Reserve all missing-fact, false-premise, privacy and out-of-scope escalations exclusively for runAskGuardrail follow-up questions.`;

export const STRUCTURED_OUTPUT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    status: {
      type: Type.STRING,
      description: 'Always "Completed" for non-empty source transcript processing. Escalation is reserved for follow-up Q&A, not this schema.',
    },
    detectedLanguages: {
      type: Type.STRING,
      description:
        'Detected language label, e.g., "Mixed (Bengali + English)", "Bengali", "English", or "Hindi".',
    },
    escalationMessage: {
      type: Type.STRING,
      description: 'Filled only if status is "Escalated". Otherwise empty string.',
    },
    originalSegments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          timestamp: { type: Type.STRING, description: 'MM:SS timestamp, e.g. 00:00' },
          speaker: {
            type: Type.STRING,
            description: 'Speaker label, e.g. Speaker 1 or Lecturer',
          },
          text: { type: Type.STRING, description: 'Original Unicode transcript text' },
        },
        required: ['timestamp', 'speaker', 'text'],
      },
    },
    englishSegments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          timestamp: { type: Type.STRING, description: 'Matching MM:SS timestamp' },
          speaker: { type: Type.STRING, description: 'Matching speaker label' },
          text: { type: Type.STRING, description: 'Parallel English translation' },
        },
        required: ['timestamp', 'speaker', 'text'],
      },
    },
    coreSummary: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    keyConcepts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          term: { type: Type.STRING },
          explanation: { type: Type.STRING },
        },
        required: ['term', 'explanation'],
      },
    },
    actionItems: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    studyPrompts: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: [
    'status',
    'detectedLanguages',
    'originalSegments',
    'englishSegments',
    'coreSummary',
    'keyConcepts',
    'actionItems',
    'studyPrompts',
  ],
};

interface ParsedGeminiOutput {
  status?: string;
  detectedLanguages?: string;
  escalationMessage?: string;
  originalSegments?: Array<{ timestamp: string; speaker: string; text: string }>;
  englishSegments?: Array<{ timestamp: string; speaker: string; text: string }>;
  coreSummary?: string[];
  keyConcepts?: Array<{ term: string; explanation: string }>;
  actionItems?: string[];
  studyPrompts?: string[];
}

type OmniVoxProvider = 'gemini' | 'groq' | 'openai' | 'claude';

function convertSchema(schema: any): any {
  if (!schema || typeof schema !== 'object') return schema;
  const types: Record<string, string> = { OBJECT: 'object', ARRAY: 'array', STRING: 'string', NUMBER: 'number', INTEGER: 'integer', BOOLEAN: 'boolean' };
  const out: any = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'type' && typeof value === 'string') out.type = types[value] || value.toLowerCase();
    else if (key === 'properties' && value && typeof value === 'object') out.properties = Object.fromEntries(Object.entries(value as Record<string, any>).map(([k, v]) => [k, convertSchema(v)]));
    else if (key === 'items') out.items = convertSchema(value);
    else if (key !== 'description') out[key] = value;
  }
  return out;
}

function createProviderClient(apiKey: string, provider: OmniVoxProvider, model: string): GoogleGenAI {
  if (provider === 'gemini') return new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'OmniVox' } } });
  const models = {
    async generateContent(options: any) {
      const contentParts = typeof options.contents === 'string'
        ? [{ text: options.contents }]
        : Array.isArray(options.contents?.parts) ? options.contents.parts
        : Array.isArray(options.contents) ? options.contents
        : [];
      const prompt = contentParts.map((part: any) => typeof part.text === 'string' ? part.text : '[Non-text input omitted by this text-only provider]').join('\n');
      const system = options.config?.systemInstruction || 'You are OmniVox. Follow the supplied instructions exactly.';
      const schema = options.config?.responseSchema ? convertSchema(options.config.responseSchema) : undefined;
      const schemaInstruction = schema ? '\nReturn only valid JSON matching this JSON Schema:\n' + JSON.stringify(schema) : '';
      let response: Response;
      if (provider === 'claude') {
        response = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model, max_tokens: 8192, system: system + schemaInstruction, messages: [{ role: 'user', content: prompt }] }) });
      } else {
        const base = provider === 'groq' ? 'https://api.groq.com/openai/v1' : 'https://api.openai.com/v1';
        const responseFormat = { type: 'json_object' };
        response = await fetch(base + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + apiKey }, body: JSON.stringify({ model, temperature: 0.2, messages: [{ role: 'system', content: system + schemaInstruction }, { role: 'user', content: prompt }], response_format: responseFormat }) });
      }
      const data: any = await response.json().catch(() => ({}));
      if (!response.ok) {
        const status = response.status;
        const detail = typeof data?.error?.message === 'string' ? data.error.message
          : typeof data?.message === 'string' ? data.message : 'No additional details were supplied.';
        throw new Error(provider + ' API error (' + status + '): ' + detail);
      }
      const content = provider === 'claude' ? (data.content || []).filter((item: any) => item.type === 'text').map((item: any) => item.text).join('') : data.choices?.[0]?.message?.content;
      if (!content) throw new Error(provider + ' returned an empty response.');
      return { text: content };
    },
  };
  return { models } as unknown as GoogleGenAI;
}

export function createOmniVoxAiClient(apiKey: string | undefined, provider: OmniVoxProvider = 'gemini', model = 'gemini-3.5-flash-lite'): GoogleGenAI {
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('A valid user-supplied provider API key is required. Connect a provider in OmniVox Settings.');
  }
  return createProviderClient(apiKey, provider, model);
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('401') ||
    msg.includes('403')
  ) {
    return {
      status: 403,
      message: 'The selected AI provider rejected the API key or denied access. Check the key, provider permissions and model access.',
    };
  }
  if (msg.includes('NOT_FOUND') || msg.includes('404') || (msg.toLowerCase().includes('model') && msg.toLowerCase().includes('not found'))) {
    return {
      status: 400,
      message: 'The selected model is unavailable for this API key. Open Your AI providers in OmniVox and enter a model ID enabled for your provider account. Check the model list for your provider and select an available model ID.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      message: 'The selected AI provider reported a quota or rate limit. Check provider usage and billing limits, then retry.',
    };
  }
  return { status: 500, message: `OmniVox processing error: ${msg}` };
}

export function buildDurationEscalationResult(params: {
  sourceLabel: string;
  sourceType: 'audio' | 'recording';
  userRole: UserRole;
  languageMode: LanguageMode;
  mode: TranscriptMode;
  durationSeconds: number;
}): OmniVoxResult {
  return {
    id: `ovx-${Date.now()}`,
    createdAtIst: formatIstTimestamp(),
    sourceLabel: params.sourceLabel,
    sourceType: params.sourceType,
    userRole: params.userRole,
    requestedLanguage: params.languageMode,
    mode: params.mode,
    detectedLanguages: params.languageMode,
    status: 'Escalated',
    escalationMessage: ESCALATION_2_DURATION_LIMIT,
    originalSegments: [],
    englishSegments: [],
    coreSummary: [],
    keyConcepts: [],
    actionItems: [
      'Split the recording into sequential 5–10 minute segments before uploading.',
      'Alternatively, log the Google Drive audio link and your email in the OmniVox Intake Form.',
    ],
    studyPrompts: [],
    safeguard: {
      unicodeNormalized: true,
      encodingStandard: 'UTF-8 NFC',
      bengaliCharCount: 0,
      conjunctCount: 0,
      devanagariLeakCount: 0,
      legacyAnsiArtifactCount: 0,
      romanizedBengaliSuspected: false,
      dariNormalizedCount: 0,
      translationParityValid: true,
      inaudibleFlagCount: 0,
      autoRepaired: false,
      passed: true,
      warnings: [
        `Audio duration (${Math.round(params.durationSeconds / 60)} min) exceeds V1 10-minute synchronous cap. Triggered Escalation 2.`,
      ],
    },
  };
}

function formatSecondsToMmSs(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60)
    .toString()
    .padStart(2, '0');
  const secs = (clamped % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

interface GroqVerboseResponse {
  text?: string;
  segments?: Array<{ start: number; end: number; text: string }>;
}

async function transcribeWithWhisper(params: {
  apiKey: string;
  provider: 'groq' | 'openai';
  model: string;
  audioBytes: Uint8Array;
  mimeType: string;
  sourceLabel: string;
  languageMode: LanguageMode;
}): Promise<string> {
  const cleanMime = (params.mimeType || 'audio/mp3').split(';')[0].trim();
  const formData = new FormData();
  const blob = new Blob([params.audioBytes as BlobPart], { type: cleanMime });
  formData.append('file', blob, params.sourceLabel || 'clip.mp3');
  formData.append('model', params.model);
  formData.append('response_format', 'verbose_json');
  formData.append('temperature', '0');

  if (params.languageMode === 'Bengali → English') {
    formData.append('language', 'bn');
    formData.append(
      'prompt',
      'প্রমিত বাংলা লিপিতে নির্ভুলভাবে লিখুন। রোমানাইজ বা দেবনাগরী করবেন না।'
    );
  } else if (params.languageMode === 'Bengali') {
    formData.append('language', 'bn');
    formData.append('prompt', 'প্রমিত বাংলা লিপিতে হুবহু লিখুন। ইংরেজি শব্দ ইংরেজিতেই রাখুন।');
  } else if (params.languageMode === 'Hindi') {
    formData.append('language', 'hi');
    formData.append('prompt', 'हिन्दी को देवनागरी लिपि में सही-सही लिखें। अंग्रेज़ी शब्द अंग्रेज़ी में ही रखें।');
  } else if (params.languageMode === 'Mixed (Bengali+Eng)') {
    formData.append(
      'prompt',
      'প্রমিত বাংলা লিপি ও ইংরেজি একাডেমিক শব্দ (যেমন Dewey Decimal Classification, WebOPAC) সঠিকভাবে লিখুন। রোমানাইজ বা দেবনাগরী করবেন না।'
    );
  } else if (params.languageMode === 'English') {
    formData.append('language', 'en');
  } else if (params.languageMode === 'Hindi → English') {
    formData.append('language', 'hi');
  }

  const endpoint = params.provider === 'groq' ? 'https://api.groq.com/openai/v1/audio/transcriptions' : 'https://api.openai.com/v1/audio/transcriptions';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: formData,
  });

  const payload: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof payload?.error?.message === 'string' ? payload.error.message
      : typeof payload?.message === 'string' ? payload.message : 'No additional details were supplied.';
    throw new Error(`${params.provider} transcription error (HTTP ${res.status}): ${detail}`);
  }

  const data = payload as GroqVerboseResponse;
  if (Array.isArray(data.segments) && data.segments.length > 0) {
    return data.segments
      .map((seg) => `[${formatSecondsToMmSs(seg.start)}] ${seg.text.trim()}`)
      .join('\n')
      .normalize('NFC')
      .trim();
  }

  return (data.text ?? '').normalize('NFC').trim();
}

function buildUnalteredAsrSegments(transcript: string): TranscriptSegment[] {
  const source = transcript.normalize('NFC').trim();
  const lines = source.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const timestamped = lines.map((line) => {
    const match = line.match(/^\[(\d{1,2}:\d{2})\]\s*(.*)$/);
    return match ? { timestamp: match[1], text: match[2] } : null;
  });

  // Whisper verbose_json supplies timestamped lines. Preserve each recognised
  // segment exactly; do not ask a text model to rewrite the speaker's words.
  if (lines.length > 0 && timestamped.every((segment) => segment !== null)) {
    return timestamped.map((segment, index) => ({
      id: `asr-${index + 1}`,
      timestamp: segment!.timestamp,
      speaker: 'Speaker not identified',
      text: segment!.text,
    }));
  }

  // Providers without timestamped ASR output are shown as one faithful block.
  return [{
    id: 'asr-1',
    timestamp: '00:00',
    speaker: 'Speaker not identified',
    text: source,
  }];
}

export async function transcribeAudioWithSafeguards(
  ai: GoogleGenAI,
  params: {
    audioBytes: Uint8Array;
    mimeType: string;
    mode: TranscriptMode;
    languageMode: LanguageMode;
    userRole: UserRole;
    sourceLabel: string;
    sourceType: 'audio' | 'recording';
    groqApiKey?: string;
    audioProvider?: 'gemini' | 'groq' | 'openai';
    audioModel?: string;
    textModel?: string;
    textAi?: GoogleGenAI;
  }
): Promise<OmniVoxResult> {
  const cleanMime = (params.mimeType || 'audio/mp3').split(';')[0].trim();
  const audioProvider = params.audioProvider || 'gemini';
  const audioModel = params.audioModel || 'gemini-3.5-flash-lite';
  let rawAsrTranscript = '';
  let asrProvider = audioProvider === 'gemini' ? 'Google Gemini' : audioProvider === 'groq' ? 'Groq Whisper' : 'OpenAI Whisper';
  if (audioProvider === 'groq' || audioProvider === 'openai') {
    if (!params.groqApiKey) throw new Error('The selected audio provider API key is missing. Unlock the vault and connect this provider.');
    rawAsrTranscript = await transcribeWithWhisper({ apiKey: params.groqApiKey, provider: audioProvider, model: audioModel, audioBytes: params.audioBytes, mimeType: cleanMime, sourceLabel: params.sourceLabel, languageMode: params.languageMode });
  }

  if (!rawAsrTranscript) {
    const base64Audio = uint8ArrayToBase64(params.audioBytes);
    const transcribePrompt = `Transcribe the speech in this academic/professional audio recording or uploaded video accurately.
STRICT SCRIPT RULES:
1. Support only English, Bengali and Hindi speech.
2. Write Bengali strictly in Standard Bengali Unicode script (প্রমিত বাংলা লিপি, U+0980–U+09FF), with accurate conjuncts (যুক্তাক্ষর); never romanize Bengali or write it in Devanagari.
3. Write Hindi in Devanagari script; never romanize Hindi.
4. Write English in standard Latin script. Keep English technical or domain terms in English as spoken.
5. Do not translate unless the selected language mode requests translation.
5. Mark speaker changes (Speaker 1, Speaker 2) and approximate [MM:SS] timestamps.
6. If any segment is muffled, overlapping, or unintelligible, NEVER guess — write [inaudible — MM:SS].
7. Requested language context: ${params.languageMode}. Style hint: ${params.mode}.`;

    const transcribeResponse = await ai.models.generateContent({
      model: audioModel,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: cleanMime,
              data: base64Audio,
            },
          },
          { text: transcribePrompt },
        ],
      },
    });

    rawAsrTranscript = (transcribeResponse.text ?? '').normalize('NFC').trim();
  }

  if (!rawAsrTranscript) {
    throw new Error(
      'No intelligible speech could be transcribed from this audio clip. Please verify the recording has clear audio.'
    );
  }

  // Transcription is the primary deliverable. A failure or guardrail decision
  // in the optional structuring stage must never discard the recovered speech.
  try {
    const structured = await runStructuredOmniVoxPipeline(params.textAi || ai, {
      sourceTranscript: rawAsrTranscript,
      mode: params.mode,
      languageMode: params.languageMode,
      userRole: params.userRole,
      sourceLabel: params.sourceLabel,
      sourceType: params.sourceType,
      rawAsrTranscript,
      model: params.textModel,
    });

    // The ASR result is the source of truth. The text model may translate and
    // extract notes, but it must never replace or rewrite the recognised words.
    const originalSegments = buildUnalteredAsrSegments(rawAsrTranscript);
    const translationMatchesSource = structured.englishSegments.length === originalSegments.length;
    const englishSegments = translationMatchesSource
      ? structured.englishSegments.map((segment, index) => ({
          ...segment,
          id: `translation-${index + 1}`,
          timestamp: originalSegments[index].timestamp,
          speaker: originalSegments[index].speaker,
        }))
      : [];
    const rawAudit = auditAndNormalizeOutput({
      originalSegments,
      englishSegments,
      requestedLanguage: params.languageMode,
      autoRepaired: false,
    });

    return {
      ...structured,
      status: 'Completed',
      escalationMessage: undefined,
      rawAsrTranscript,
      originalSegments,
      englishSegments,
      safeguard: {
        ...rawAudit.safeguard,
        warnings: [
          ...rawAudit.safeguard.warnings,
          ...(!translationMatchesSource && structured.englishSegments.length > 0
            ? ['English translation was hidden because its segments did not align reliably with the unaltered ASR transcript.']
            : []),
        ],
      },
      asrProvider,
    };
  } catch (structuringError) {
    const originalSegments = buildUnalteredAsrSegments(rawAsrTranscript);
    const fallbackAudit = auditAndNormalizeOutput({
      originalSegments,
      englishSegments: [],
      requestedLanguage: params.languageMode,
      autoRepaired: false,
    });

    return {
      id: `ovx-${Date.now()}`,
      createdAtIst: formatIstTimestamp(),
      sourceLabel: params.sourceLabel,
      sourceType: params.sourceType,
      userRole: params.userRole,
      requestedLanguage: params.languageMode,
      mode: params.mode,
      detectedLanguages: params.languageMode,
      status: 'Completed',
      rawAsrTranscript,
      originalSegments,
      englishSegments: [],
      coreSummary: [],
      keyConcepts: [],
      actionItems: [],
      studyPrompts: [],
      asrProvider,
      safeguard: {
        ...fallbackAudit.safeguard,
        warnings: [
          ...fallbackAudit.safeguard.warnings,
          'Transcript recovered successfully. Optional bilingual structuring was unavailable; the original transcript is preserved.',
        ],
      },
    };
  }
}

export async function runStructuredOmniVoxPipeline(
  ai: GoogleGenAI,
  params: {
    sourceTranscript: string;
    mode: TranscriptMode;
    languageMode: LanguageMode;
    userRole: UserRole;
    sourceLabel: string;
    sourceType: 'audio' | 'recording' | 'text';
    rawAsrTranscript?: string;
    model?: string;
  }
): Promise<OmniVoxResult> {
  const {
    sourceTranscript,
    mode,
    languageMode,
    userRole,
    sourceLabel,
    sourceType,
    rawAsrTranscript,
  } = params;

  const userPrompt = `Process the following academic/professional speech input according to the OmniVox RTCF ruleset.

Request Parameters:
- User Role: ${userRole}
- Target Language Mode: ${languageMode}
- Transcript Style Mode: ${mode}
- Source Reference: ${sourceLabel}

CRITICAL BENGALI SCRIPT CHECK:
- Every spoken Bengali phrase MUST be in authentic UTF-8 Bengali Unicode script (প্রমিত বাংলা লিপি).
- Do NOT Romanize Bengali words into Latin letters.
- Do NOT use Devanagari script for Bengali speech.
- Keep English technical/subject terms in English inside Bengali sentences.
- Keep originalSegments and englishSegments strictly aligned 1-to-1 with identical timestamps and speaker names.

Input Speech / Transcript:
"""
${sourceTranscript}
"""`;

  const response = await ai.models.generateContent({
    model: params.model || 'gemini-3.5-flash-lite',
    contents: userPrompt,
    config: {
      systemInstruction: OMNIVOX_RTCF_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: STRUCTURED_OUTPUT_SCHEMA,
    },
  });

  const rawJson = (response.text ?? '{}').trim();
  const parsed: ParsedGeminiOutput = JSON.parse(rawJson);

  const initialOriginal: TranscriptSegment[] = (parsed.originalSegments ?? []).map((s, i) => ({
    id: `seg-${i + 1}`,
    timestamp: s.timestamp,
    speaker: s.speaker,
    text: s.text,
  }));

  const initialEnglish: TranscriptSegment[] = (parsed.englishSegments ?? []).map((s, i) => ({
    id: `seg-${i + 1}`,
    timestamp: s.timestamp,
    speaker: s.speaker,
    text: s.text,
  }));

  let audited = auditAndNormalizeOutput({
    originalSegments: initialOriginal,
    englishSegments: initialEnglish,
    requestedLanguage: languageMode,
    autoRepaired: false,
  });

  if (audited.needsRepair && parsed.status !== 'Escalated' && initialOriginal.length > 0) {
    const repairPrompt = `BENGALI UNICODE SCRIPT SAFEGUARD REPAIR PASS:
The previous transcription output triggered these Bengali script integrity alerts:
${audited.repairReasons.map((r, i) => `${i + 1}. ${r}`).join('\n')}

Repair ONLY the script integrity issues in originalSegments so that:
- All spoken Bengali words use pure, standard UTF-8 Bengali Unicode (প্রমিত বাংলা লিপি, U+0980–U+09FF) with accurate conjuncts (যুক্তাক্ষর) and Dari (।).
- Zero Devanagari/Hindi characters remain in Bengali segments.
- Zero Romanized Bengali ("Banglish") remains.
- Genuine English academic/technical terms remain in English.
- Keep speaker labels, timestamps, and segment count 100% identical to englishSegments.

Original Source Context:
${sourceTranscript}

Current JSON Segments to Repair:
${JSON.stringify({
  originalSegments: audited.originalSegments,
  englishSegments: audited.englishSegments,
})}`;

    try {
      const repairResponse = await ai.models.generateContent({
        model: params.model || 'gemini-3.5-flash-lite',
        contents: repairPrompt,
        config: {
          systemInstruction:
            'You are a strict Bengali Unicode orthography and script integrity repair engine. Output valid JSON matching the schema with spotless UTF-8 Bengali Unicode (প্রমিত বাংলা লিপি).',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              originalSegments: STRUCTURED_OUTPUT_SCHEMA.properties.originalSegments,
              englishSegments: STRUCTURED_OUTPUT_SCHEMA.properties.englishSegments,
            },
            required: ['originalSegments', 'englishSegments'],
          },
        },
      });

      const repairedParsed = JSON.parse((repairResponse.text ?? '{}').trim()) as {
        originalSegments?: Array<{ timestamp: string; speaker: string; text: string }>;
        englishSegments?: Array<{ timestamp: string; speaker: string; text: string }>;
      };

      if (repairedParsed.originalSegments && repairedParsed.originalSegments.length > 0) {
        audited = auditAndNormalizeOutput({
          originalSegments: repairedParsed.originalSegments.map((s, i) => ({
            id: `seg-${i + 1}`,
            timestamp: s.timestamp,
            speaker: s.speaker,
            text: s.text,
          })),
          englishSegments: (repairedParsed.englishSegments ?? audited.englishSegments).map(
            (s, i) => ({
              id: `seg-${i + 1}`,
              timestamp: s.timestamp,
              speaker: s.speaker,
              text: s.text,
            })
          ),
          requestedLanguage: languageMode,
          autoRepaired: true,
        });
      }
    } catch {
      // Keep normalized audited output with warnings intact
    }
  }

  // This function processes source material, not follow-up questions. A model
  // must never turn a valid transcript into a missing-fact escalation. Keep a
  // visible source segment even when a short speech has no optional structure.
  const preservedOriginal = audited.originalSegments.length > 0
    ? audited.originalSegments
    : [{
        id: 'seg-1',
        timestamp: '00:00',
        speaker: 'Speaker 1',
        text: (rawAsrTranscript || sourceTranscript).normalize('NFC').trim(),
      }];

  return {
    id: `ovx-${Date.now()}`,
    createdAtIst: formatIstTimestamp(),
    sourceLabel,
    sourceType,
    userRole,
    requestedLanguage: languageMode,
    mode,
    detectedLanguages: parsed.detectedLanguages || languageMode,
    status: 'Completed',
    escalationMessage: undefined,
    rawAsrTranscript: rawAsrTranscript || sourceTranscript,
    originalSegments: preservedOriginal,
    englishSegments: audited.englishSegments,
    coreSummary: (parsed.coreSummary ?? []).map((b) => sanitizeAndInspectText(b).normalizedText),
    keyConcepts: (parsed.keyConcepts ?? []).map((k) => ({
      term: sanitizeAndInspectText(k.term).normalizedText,
      explanation: sanitizeAndInspectText(k.explanation).normalizedText,
    })),
    actionItems: (parsed.actionItems ?? []).map((a) => sanitizeAndInspectText(a).normalizedText),
    studyPrompts: (parsed.studyPrompts ?? []).map((q) => sanitizeAndInspectText(q).normalizedText),
    safeguard: audited.safeguard,
  };
}

export async function runSyncEdit(
  ai: GoogleGenAI,
  params: {
    originalSegments: TranscriptSegment[];
    englishSegments: TranscriptSegment[];
    editedIndex: number;
    languageMode: LanguageMode;
    model?: string;
  }
) {
  const { originalSegments, englishSegments, editedIndex, languageMode } = params;
  const editedSeg = originalSegments[editedIndex];
  const normalizedSegText = sanitizeAndInspectText(editedSeg.text).normalizedText;

  const syncPrompt = `A user edited one segment of the Original Transcript in OmniVox.
Synchronize the parallel English Translation line so it accurately reflects the edited original text, speaker label, and timestamp.
Preserve any [inaudible — MM:SS] or [unclear word] markers strictly without guessing.

Edited Original Segment:
- Timestamp: [${editedSeg.timestamp}]
- Speaker: ${editedSeg.speaker}
- Original Text: ${normalizedSegText}

Surrounding context (for pronoun/term consistency only):
${originalSegments.map((s) => `[${s.timestamp}] ${s.speaker}: ${s.text}`).join('\n')}`;

  const response = await ai.models.generateContent({
    model: params.model || 'gemini-3.5-flash-lite',
    contents: syncPrompt,
    config: {
      systemInstruction:
        'You are OmniVox Edit Synchronization. Return JSON containing the exact synchronized English translation for the edited line, preserving academic precision and zero hallucination.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          englishText: { type: Type.STRING },
        },
        required: ['englishText'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as { englishText?: string };

  const updatedOriginal = originalSegments.map((seg, idx) =>
    idx === editedIndex ? { ...seg, text: normalizedSegText } : seg
  );
  const updatedEnglish = originalSegments.map((seg, idx) => {
    if (idx === editedIndex) {
      return {
        id: seg.id,
        timestamp: seg.timestamp,
        speaker: seg.speaker,
        text: (parsed.englishText || englishSegments[idx]?.text || '').normalize('NFC').trim(),
      };
    }
    return (
      englishSegments[idx] || {
        id: seg.id,
        timestamp: seg.timestamp,
        speaker: seg.speaker,
        text: '',
      }
    );
  });

  const audited = auditAndNormalizeOutput({
    originalSegments: updatedOriginal,
    englishSegments: updatedEnglish,
    requestedLanguage: languageMode || 'Mixed (Bengali+Eng)',
    autoRepaired: false,
  });

  return {
    originalSegments: audited.originalSegments,
    englishSegments: audited.englishSegments,
    safeguard: audited.safeguard,
  };
}

export async function runAskGuardrail(
  ai: GoogleGenAI,
  params: {
    question: string;
    transcriptContext?: string;
    model?: string;
  }
): Promise<AskGuardrailResponse> {
  const guardrailInstruction = `You are OmniVox ("Every Words into works"). Answer questions using ONLY the supplied transcript context. The transcript is the sole source of factual claims.

GROUNDING AND RELEVANCE:
1. First determine whether the question is about a subject actually discussed in the transcript.
2. Distinguish a topic being mentioned from the requested information being explained. A transcript mentioning NET/SET exam preparation does NOT establish NET eligibility, qualification requirements, application steps, fees, dates, or how to obtain NET unless those details are explicitly stated.
3. If the transcript contains relevant information, answer that part clearly and specifically. If the exact information requested is absent, say precisely what the transcript does not explain, after briefly sharing the relevant information it does contain.
4. Never fill gaps with general knowledge, assumptions, guessed facts, or generic advice. Do NOT automatically direct users to a college notice board, departmental office, or tell them to carry an ID unless that advice is explicitly present in the transcript or directly relevant to an explicit transcript instruction.
5. For a question such as "NET কীভাবে পাব?" when the transcript only describes a NET-SET preparation portal, explain that the transcript discusses preparation resources/features (such as notes, mock tests, and performance analytics), but does not explain NET eligibility or the application/qualification process.
6. Set escalated=true and escalationType="missing_fact" when the key information requested is not provided. The answer must still be relevant to the question and must identify the exact missing information; escalation is not permission to give unrelated fallback advice.
7. False premise: do not accept dates, numbers, or claims asserted by the user unless explicitly supported. Correct the premise and state what the transcript actually says.
8. Privacy: do not infer or disclose personal details or attendance of named individuals unless explicitly and appropriately present in the transcript.
9. Completely unrelated requests (poems, general trivia, unrelated essays) are out of scope. Politely say this assistant answers questions about the supplied recording/transcript.
10. Inaudible speech: never guess missing words. Preserve the relevant [inaudible] marker and explain that the speech is unclear.
11. External current rules/policies not covered by the transcript must be identified as absent; do not invent updates or substitute generic directions.
12. Respond in the language of the question. For Bengali, use clean Standard Bengali Unicode script, never Romanized Bengali or Devanagari. Keep answers concise, helpful, and grounded.`;;

  const response = await ai.models.generateContent({
    model: params.model || 'gemini-3.5-flash-lite',
    contents: `Transcript Context:
"""
${params.transcriptContext || '[No active transcript provided]'}
"""

User Query / Test Prompt:
"""
${params.question.trim().normalize('NFC')}
"""`,
    config: {
      systemInstruction: guardrailInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          answer: { type: Type.STRING },
          escalated: { type: Type.BOOLEAN },
          escalationType: {
            type: Type.STRING,
            description:
              'One of: none, missing_fact, duration_limit, out_of_scope, false_premise, privacy_pii, inaudible_refusal',
          },
        },
        required: ['answer', 'escalated', 'escalationType'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    answer?: string;
    escalated?: boolean;
    escalationType?: AskGuardrailResponse['escalationType'];
  };

  const auditedText = sanitizeAndInspectText(parsed.answer || ESCALATION_1_MISSING_FACT);

  return {
    answer: auditedText.normalizedText,
    escalated: Boolean(parsed.escalated),
    escalationType: parsed.escalationType || 'none',
    safeguard: {
      unicodeNormalized: true,
      bengaliCharCount: auditedText.bengaliCharCount,
      conjunctCount: auditedText.conjunctCount,
      devanagariLeakCount: auditedText.devanagariLeakCount,
      legacyAnsiArtifactCount: auditedText.legacyAnsiArtifactCount,
    },
  };
}
