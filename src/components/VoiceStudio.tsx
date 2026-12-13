import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  Edit3,
  FileAudio,
  FileText,
  Languages,
  Loader2,
  Mic,
  Printer,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { SAMPLE_PRESETS } from '../data/dossierData.ts';
import type { AIProvider } from '../types/aiProviders.ts';
import { getProviderKey, listConfiguredProviders } from '../utils/secureKeyVault.ts';
type ModelTask = 'text' | 'audio';
async function selectAvailableModel(provider: AIProvider, task: ModelTask, apiKey: string, languageMode?: LanguageMode, mediaType?: 'audio' | 'video'): Promise<string> {
  const response = await fetch('/api/omnivox/select-model', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider, task, apiKey, languageMode, mediaType }),
    cache: 'no-store',
  });
  const data = await response.json() as { ok?: boolean; model?: string; error?: string };
  if (!response.ok || !data.ok || !data.model) throw new Error(data.error || 'OmniVox could not select a compatible model.');
  return data.model;
}
import type {
  AskGuardrailResponse,
  LanguageMode,
  OmniVoxResult,
  TranscriptMode,
  UserRole,
} from '../types/omnivox.ts';
import {
  downloadUtf8File,
  exportResultAsWordDoc,
  formatResultAsMarkdown,
  formatResultAsPlainText,
} from '../utils/exporters.ts';

interface VoiceStudioProps {
  result: OmniVoxResult | null;
  onResultChange: (next: OmniVoxResult) => void;
  onLogToQc: (res: OmniVoxResult) => void;
  prefillInput?: {
    text: string;
    role: UserRole;
    languageMode: LanguageMode;
    mode: TranscriptMode;
    sourceLabel: string;
  } | null;
  onPrefillConsumed?: () => void;
  onUnlockRequired?: () => void;
}

type InputTab = 'audio' | 'record' | 'text';

const MAX_FREE_TIER_SECONDS = 600; // 10 minutes

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60)
    .toString()
    .padStart(2, '0');
  const s = Math.floor(sec % 60)
    .toString()
    .padStart(2, '0');
  return `${m}:${s}`;
}

function getRecordingExtension(mimeType: string): string {
  const mime = mimeType.split(';')[0].trim().toLowerCase();
  const extensions: Record<string, string> = {
    'audio/webm': 'webm',
    'audio/ogg': 'ogg',
    'audio/mp4': 'm4a',
    'audio/mpeg': 'mp3',
    'audio/wav': 'wav',
    'audio/wave': 'wav',
    'audio/x-wav': 'wav',
    'audio/aac': 'aac',
    'audio/3gpp': '3gp',
  };
  return extensions[mime] || 'audio';
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function createRecordingFilename(mimeType: string): string {
  const now = new Date();
  const date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const time = [String(now.getHours()).padStart(2, '0'), String(now.getMinutes()).padStart(2, '0')].join('');
  return `OmniVox_Recording_${date}_${time}.${getRecordingExtension(mimeType)}`;
}

function splitTranscriptRows(text: string, fallbackTimestamp: string): Array<{ timestamp: string; text: string }> {
  const matches = [...text.matchAll(/\[\s*(\d{1,2}:\d{2}(?::\d{2})?)\s*\]\s*/g)];
  if (!matches.length) return [{ timestamp: fallbackTimestamp, text: text.trim() }];
  return matches.map((match, index) => {
    const start = (match.index ?? 0) + match[0].length;
    const end = index + 1 < matches.length ? (matches[index + 1].index ?? text.length) : text.length;
    const parts = match[1].split(':');
    const timestamp = parts.length === 2 ? `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}` : match[1];
    return { timestamp, text: text.slice(start, end).trim() };
  }).filter((row) => row.text.length > 0);
}
function removeEmbeddedTimestamps(text: string): string {
  return text.replace(/\[\s*\d{1,2}:\d{2}(?::\d{2})?\s*\]\s*/g, '').replace(/\s+/g, ' ').trim();
}

export const VoiceStudio: React.FC<VoiceStudioProps> = ({
  result,
  onResultChange,
  onLogToQc,
  prefillInput,
  onPrefillConsumed,
  onUnlockRequired,
}) => {
  const [inputTab, setInputTab] = useState<InputTab>('audio');
  const [userRole, setUserRole] = useState<UserRole>('Faculty');
  const [languageMode, setLanguageMode] = useState<LanguageMode>('Mixed (Bengali+Eng)');
  const [transcriptMode, setTranscriptMode] = useState<TranscriptMode>('Clean');
  const [textModel, setTextModel] = useState(() => { const saved = localStorage.getItem('omnivox_text_model') || ''; return saved === 'gemini-2.5-flash' ? 'gemini-3.5-flash-lite' : saved; });
  const [audioModel, setAudioModel] = useState(() => { const saved = localStorage.getItem('omnivox_audio_model') || ''; return saved === 'gemini-2.5-flash' ? 'gemini-3.5-flash-lite' : saved; });
  const selectConnectedModel = async (task: ModelTask, language?: LanguageMode, mediaType: 'audio' | 'video' = 'audio') => {
    const configured = await listConfiguredProviders();
    const candidates: AIProvider[] = (mediaType === 'video' ? ['gemini'] : ['gemini', 'groq']).filter((p) => configured.includes(p));
    if (!candidates.length) {
      onUnlockRequired?.();
      throw new Error(mediaType === 'video' ? 'MP4 processing requires a Gemini API key. Connect Gemini to continue.' : 'Connect Google Gemini or Groq with your API key to start.');
    }
    const failures: string[] = [];
    for (const provider of candidates) {
      const apiKey = await getProviderKey(provider);
      if (!apiKey) continue;
      try {
        const model = await selectAvailableModel(provider, task, apiKey, language, mediaType);
        return { provider, apiKey, model };
      } catch (err) { failures.push(err instanceof Error ? err.message : 'Model unavailable.'); }
    }
    throw new Error(failures[0] || 'No compatible model is available. Connect another supported provider and try again.');
  };

  // Text input state
  const [rawText, setRawText] = useState<string>('');
  const [sourceLabel, setSourceLabel] = useState<string>('');

  // Audio upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadedFileDownloaded, setUploadedFileDownloaded] = useState<boolean>(false);
  const [audioDuration, setAudioDuration] = useState<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Live voice recording state
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordSeconds, setRecordSeconds] = useState<number>(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordingFilename, setRecordingFilename] = useState<string>('');
  const [recordingDownloaded, setRecordingDownloaded] = useState<boolean>(false);
  const [recordError, setRecordError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // Processing state
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [processingStage, setProcessingStage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedMd, setCopiedMd] = useState<boolean>(false);
  const [loggedFeedback, setLoggedFeedback] = useState<boolean>(false);
  const [transcriptDisplay, setTranscriptDisplay] = useState<'timestamped' | 'plain'>('timestamped');

  // Inline Edit Synchronization state
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editDraftSpeaker, setEditDraftSpeaker] = useState<string>('');
  const [editDraftTimestamp, setEditDraftTimestamp] = useState<string>('');
  const [editDraftText, setEditDraftText] = useState<string>('');
  const [isSyncingEdit, setIsSyncingEdit] = useState<boolean>(false);
  const [recentlySyncedIndex, setRecentlySyncedIndex] = useState<number | null>(null);

  // Grounded Q&A / Guardrail state
  const [askQuestion, setAskQuestion] = useState<string>('');
  const [isAsking, setIsAsking] = useState<boolean>(false);
  const [askHistory, setAskHistory] = useState<
    Array<{ question: string; response: AskGuardrailResponse }>
  >([]);

  // Consume external prefill (e.g. from Intake QC Sheet)
  useEffect(() => {
    if (prefillInput) {
      setInputTab('text');
      setRawText(prefillInput.text);
      setUserRole(prefillInput.role);
      setLanguageMode(prefillInput.languageMode);
      setTranscriptMode(prefillInput.mode);
      setSourceLabel(prefillInput.sourceLabel);
      onPrefillConsumed?.();
    }
  }, [prefillInput, onPrefillConsumed]);

  // Cleanup recorder object URLs and timers on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => undefined);
      }
    };
  }, [recordedUrl]);

  const handleFileChange = (file: File | null) => {
    setErrorMessage(null);
    if (!file) return;
    if (selectedFile && !uploadedFileDownloaded) {
      const confirmed = window.confirm(
        'Your current uploaded original file has not been downloaded. Replacing it will remove it from this session. Download it first or continue and replace it?'
      );
      if (!confirmed) {
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }
    }
    setSelectedFile(file);
    setUploadedFileDownloaded(false);
    setAudioDuration(0);
    setSourceLabel(file.name);

    // Probe audio/video duration locally before uploading.
    const probeUrl = URL.createObjectURL(file);
    const mediaEl = document.createElement(file.type.startsWith('video/') ? 'video' : 'audio');
    mediaEl.preload = 'metadata';
    mediaEl.onloadedmetadata = () => {
      const dur = Number.isFinite(mediaEl.duration) ? Math.round(mediaEl.duration) : 0;
      setAudioDuration(dur);
      URL.revokeObjectURL(probeUrl);
    };
    mediaEl.onerror = () => {
      setAudioDuration(0);
      URL.revokeObjectURL(probeUrl);
    };
    mediaEl.src = probeUrl;
  };

  const startRecording = async () => {
    if (recordedBlob && !recordingDownloaded) {
      const confirmed = window.confirm('Your previous recording has not been downloaded. Starting a new recording will replace it. Download it first or continue and discard it?');
      if (!confirmed) return;
    }
    if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    setRecordedBlob(null);
    setRecordedUrl(null);
    setRecordingFilename('');
    setRecordingDownloaded(false);
    setRecordError(null);
    setErrorMessage(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        setRecordedBlob(blob);
        const filename = createRecordingFilename(blob.type || recorder.mimeType || 'application/octet-stream');
        setRecordingFilename(filename);
        setRecordingDownloaded(false);
        setRecordedUrl(URL.createObjectURL(blob));
        setSourceLabel(filename);
        stream.getTracks().forEach((t) => t.stop());
      };

      // Live waveform meter via Web Audio API
      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const drawMeter = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        analyser.getByteFrequencyData(dataArray);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const barCount = 28;
        const barWidth = Math.floor(canvas.width / barCount) - 3;
        for (let i = 0; i < barCount; i++) {
          const val = dataArray[i % dataArray.length] / 255;
          const barHeight = Math.max(4, val * (canvas.height - 6));
          const x = i * (barWidth + 3);
          const y = (canvas.height - barHeight) / 2;
          ctx.fillStyle = i % 2 === 0 ? '#1557C0' : '#22C8DA';
          ctx.fillRect(x, y, barWidth, barHeight);
        }
        animFrameRef.current = requestAnimationFrame(drawMeter);
      };

      recorder.start(250);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setRecordedBlob(null);
      setRecordSeconds(0);
      drawMeter();

      timerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => {
          if (prev + 1 >= MAX_FREE_TIER_SECONDS) {
            stopRecording();
            return MAX_FREE_TIER_SECONDS;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setRecordError(
        'Microphone permission was denied or unavailable. You can upload an audio file or paste a transcript instead.'
      );
    }
  };

  const downloadRecordedAudio = () => {
    if (!recordedBlob) return;
    const objectUrl = URL.createObjectURL(recordedBlob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = recordingFilename || createRecordingFilename(recordedBlob.type);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    setRecordingDownloaded(true);
  };

  const downloadUploadedAudio = () => {
    if (!selectedFile) return;
    const objectUrl = URL.createObjectURL(selectedFile);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = selectedFile.name || 'OmniVox_Original_Audio';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    setUploadedFileDownloaded(true);
  };

  const discardUploadedAudio = () => {
    if (!selectedFile) return;
    const confirmed = window.confirm(
      uploadedFileDownloaded
        ? 'Remove this uploaded file from the current OmniVox session?'
        : 'This original uploaded file has not been downloaded. Remove it from this session anyway?'
    );
    if (!confirmed) return;
    setSelectedFile(null);
    setUploadedFileDownloaded(false);
    setAudioDuration(0);
    setSourceLabel('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => undefined);
    }
    setIsRecording(false);
  };

  const handleProcess = async () => {
    setErrorMessage(null);
    setLoggedFeedback(false);
    setEditingIndex(null);
    setAskHistory([]);

    try {
      setIsProcessing(true);

      if (inputTab === 'text') {
        if (!rawText.trim()) {
          setErrorMessage('Please enter or select a speech transcript to process.');
          setIsProcessing(false);
          return;
        }
        const selection = await selectConnectedModel('text');
        const { provider, apiKey: key, model: chosenModel } = selection;
        setTextModel(chosenModel);
        localStorage.setItem('omnivox_text_model', chosenModel);
        setProcessingStage('Applying OmniVox RTCF rules and Bengali Unicode safeguards...');
        const res = await fetch('/api/omnivox/process-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-OmniVox-Provider-Key': key },
          body: JSON.stringify({
            provider,
            model: chosenModel,
            text: rawText,
            mode: transcriptMode,
            languageMode,
            userRole,
            sourceLabel: sourceLabel || 'Raw_Transcript.txt',
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to process transcript.');
        onResultChange(data as OmniVoxResult);
      } else {
        const audioPayload = inputTab === 'audio' ? selectedFile : recordedBlob;
        const duration = inputTab === 'audio' ? audioDuration : recordSeconds;
        if (!audioPayload) {
          setErrorMessage(
            inputTab === 'audio'
              ? 'Please select an audio file or MP4 video containing an audio track.'
              : 'Please record a voice clip before processing.'
          );
          setIsProcessing(false);
          return;
        }

        const mediaType = selectedFile?.type.startsWith('video/') ? 'video' : 'audio';
        const audioSelection = await selectConnectedModel('audio', languageMode, mediaType);
        const textSelection = await selectConnectedModel('text');
        const { provider: audioProvider, apiKey: audioKey, model: chosenAudioModel } = audioSelection;
        const { provider: textProvider, apiKey: textKey, model: chosenTextModel } = textSelection;
        setAudioModel(chosenAudioModel);
        localStorage.setItem('omnivox_audio_model', chosenAudioModel);
        setTextModel(chosenTextModel);
        localStorage.setItem('omnivox_text_model', chosenTextModel);
        setProcessingStage('Stage 1/2: Transcribing speech · Stage 2/2: Structuring bilingual output...');
        const formData = new FormData();
        const filename =
          inputTab === 'audio' && selectedFile
            ? selectedFile.name
            : sourceLabel || 'Voice_Memo.webm';
        formData.append('audio', audioPayload, filename);
        formData.append('mode', transcriptMode);
        formData.append('languageMode', languageMode);
        formData.append('userRole', userRole);
        formData.append('sourceType', inputTab === 'audio' ? 'audio' : 'recording');
        formData.append('durationSeconds', String(duration));
        formData.append('audioProvider', audioProvider);
        formData.append('audioModel', chosenAudioModel);
        formData.append('textProvider', textProvider);
        formData.append('textModel', chosenTextModel);

        const res = await fetch('/api/omnivox/process-audio', {
          method: 'POST',
          headers: { 'X-OmniVox-Provider-Key': audioKey, 'X-OmniVox-Text-Key': textKey },
          body: formData,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to transcribe audio.');
        onResultChange(data as OmniVoxResult);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unexpected processing error.');
    } finally {
      setIsProcessing(false);
      setProcessingStage('');
    }
  };

  const beginEditSegment = (idx: number) => {
    if (!result) return;
    const seg = result.originalSegments[idx];
    setEditingIndex(idx);
    setEditDraftSpeaker(seg.speaker);
    setEditDraftTimestamp(seg.timestamp);
    setEditDraftText(seg.text);
  };

  const handleSaveAndSyncEdit = async () => {
    if (!result || editingIndex === null) return;
    setIsSyncingEdit(true);
    setErrorMessage(null);
    try {
      const nextOriginal = result.originalSegments.map((seg, idx) =>
        idx === editingIndex
          ? {
              ...seg,
              speaker: editDraftSpeaker.trim() || seg.speaker,
              timestamp: editDraftTimestamp.trim() || seg.timestamp,
              text: editDraftText.trim(),
            }
          : seg
      );

      const selection = await selectConnectedModel('text');
      const { provider, apiKey: key, model: chosenModel } = selection;
        setTextModel(chosenModel);
        localStorage.setItem('omnivox_text_model', chosenModel);
      const res = await fetch('/api/omnivox/sync-edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-OmniVox-Provider-Key': key },
        body: JSON.stringify({
          provider,
          model: chosenModel,
          originalSegments: nextOriginal,
          englishSegments: result.englishSegments,
          editedIndex: editingIndex,
          languageMode: result.requestedLanguage,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to synchronize translation.');

      onResultChange({
        ...result,
        originalSegments: data.originalSegments,
        englishSegments: data.englishSegments,
        safeguard: data.safeguard,
      });
      setRecentlySyncedIndex(editingIndex);
      setEditingIndex(null);
      window.setTimeout(() => setRecentlySyncedIndex(null), 2600);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Edit sync failed.');
    } finally {
      setIsSyncingEdit(false);
    }
  };

  const handleCopyMarkdown = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(formatResultAsMarkdown(result));
    setCopiedMd(true);
    window.setTimeout(() => setCopiedMd(false), 2000);
  };

  const handleAskFollowUp = async (promptOverride?: string) => {
    const q = (promptOverride ?? askQuestion).trim();
    if (!q || !result) return;
    setIsAsking(true);
    setErrorMessage(null);
    try {
      const context = result.originalSegments
        .map((s) => `[${s.timestamp}] ${s.speaker}: ${s.text}`)
        .join('\n');
      const selection = await selectConnectedModel('text');
      const { provider, apiKey: key, model: chosenModel } = selection;
        setTextModel(chosenModel);
        localStorage.setItem('omnivox_text_model', chosenModel);
      const res = await fetch('/api/omnivox/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-OmniVox-Provider-Key': key },
        body: JSON.stringify({ provider, model: chosenModel, question: q, transcriptContext: context }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Guardrail query failed.');
      setAskHistory((prev) => [...prev, { question: q, response: data as AskGuardrailResponse }]);
      if (!promptOverride) setAskQuestion('');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Query error.');
    } finally {
      setIsAsking(false);
    }
  };

  const renderTranscriptTextWithInaudibleHighlight = (text: string) => {
    const parts = text.split(/(\[(?:inaudible(?:\s*[—–-]\s*\d{2}:\d{2})?|unclear(?:\s+word)?)\])/gi);
    return parts.map((part, i) => {
      if (/^\[(?:inaudible|unclear)/i.test(part)) {
        return (
          <mark
            key={i}
            className="bg-amber-100 text-amber-900 font-mono text-[13px] px-1.5 py-0.5 rounded"
          >
            {part}
          </mark>
        );
      }
      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  };

  const inputModeCards: Array<{
    id: InputTab;
    title: string;
    subtitle: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    {
      id: 'audio',
      title: 'Upload Audio',
      subtitle: '.m4a, .mp3, .wav · up to 10 min',
      icon: Upload,
    },
    {
      id: 'record',
      title: 'Record Voice',
      subtitle: 'Live mic capture · zero storage',
      icon: Mic,
    },
    {
      id: 'text',
      title: 'Paste Transcript',
      subtitle: 'Bengali, English, or Benglish',
      icon: FileText,
    },
  ];

  const activeModeLabel =
    inputModeCards.find((c) => c.id === inputTab)?.title ?? 'Paste Transcript';

  return (
    <div className="space-y-5">
      {/* 3 Compact Interactive Input Mode Cards */}
      <div
        className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 no-print"
        role="tablist"
        aria-label="Voice input modes"
      >
        {inputModeCards.map((card) => {
          const Icon = card.icon;
          const active = inputTab === card.id;
          return (
            <button
              key={card.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setInputTab(card.id)}
              className={`group flex items-center gap-3.5 p-3.5 rounded-xl border text-left transition-all duration-150 cursor-pointer min-w-0 ${
                active
                  ? 'bg-[#062430] border-[#062430] text-white shadow-[0_6px_18px_rgba(6,36,48,0.16)]'
                  : 'bg-[#F7FBFD] border-[#BBD6E0] text-[#062430] hover:border-[#1557C0]/60 hover:bg-[#EFF8FB]'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  active
                    ? 'bg-[#1557C0] text-[#4CE0EC]'
                    : 'bg-[#D8EBF1] text-[#1557C0] group-hover:bg-[#CBE5EE]'
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div
                  className={`text-sm font-semibold leading-tight truncate ${
                    active ? 'text-white' : 'text-[#062430]'
                  }`}
                >
                  {card.title}
                </div>
                <div
                  className={`text-xs mt-0.5 truncate ${
                    active ? 'text-[#B8D8DF]' : 'text-[#486B78]'
                  }`}
                >
                  {card.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Capture & Configuration Surface */}
      <section className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl overflow-hidden no-print">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 bg-[#E7F3F7] border-b border-[#C4DCE4]">
          <span className="text-xs font-semibold text-[#062430]">{activeModeLabel}</span>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#3B606E]">
            <span>UTF-8 Bengali Script Safeguard Active</span>
            <span aria-hidden="true">·</span>
            <span>5–10 min synchronous cap</span>
            <span aria-hidden="true">·</span>
            <span>Zero permanent audio storage</span>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          {/* Tab 1: Audio Upload */}
          {inputTab === 'audio' && (
            <div className="space-y-3">
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0] ?? null;
                  if (f) handleFileChange(f);
                }}
                className="border border-dashed border-slate-300 hover:border-[#1557C0] rounded-lg px-6 py-7 text-center transition-colors cursor-pointer bg-slate-50/50"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*,video/mp4,.mp4,.m4a,.mp3,.wav,.webm,.ogg"
                  className="hidden"
                  onChange={(e) => {
                    handleFileChange(e.target.files?.[0] ?? null);
                    e.currentTarget.value = '';
                  }}
                />
                <FileAudio className="w-7 h-7 text-[#1557C0] mx-auto mb-2" />
                {selectedFile ? (
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900">{selectedFile.name}</p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {formatFileSize(selectedFile.size)}
                      {audioDuration > 0 ? ` · Duration ${formatSeconds(audioDuration)}` : ''}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); downloadUploadedAudio(); }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#BBD6E0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1557C0] hover:bg-[#EFF8FB]"
                      >
                        <Download className="h-3.5 w-3.5" /> Download original file
                      </button>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); discardUploadedAudio(); }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        Remove upload
                      </button>
                      {uploadedFileDownloaded && (
                        <span className="text-xs font-semibold text-emerald-700">Download initiated</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      Original upload remains available in this session if processing fails. Download it before replacing or removing it.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-slate-800">
                      Drop phone Voice Recorder clip here or click to browse
                    </p>
                    <p className="text-xs text-slate-500">
                      Supports .m4a, .mp3, .wav, .webm up to 10 minutes (100 MB max)
                    </p>
                  </div>
                )}
              </div>

              {audioDuration > MAX_FREE_TIER_SECONDS && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-xs">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <p>
                    Clip duration ({formatSeconds(audioDuration)}) exceeds the V1 10-minute
                    synchronous limit. Submitting will trigger OmniVox Escalation 2 with 10-minute
                    splitting instructions.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Live Voice Recorder */}
          {inputTab === 'record' && (
            <div className="border border-slate-200 rounded-lg p-5 bg-slate-50/40 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  {!isRecording ? (
                    <button
                      type="button"
                      onClick={startRecording}
                      className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1557C0] hover:bg-[#11469E] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Mic className="w-3.5 h-3.5" />
                      Start Recording
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      Stop Recording
                    </button>
                  )}

                  <span className="font-mono text-sm font-medium text-slate-900 tabular-nums">
                    {formatSeconds(recordSeconds)} / 10:00
                  </span>
                </div>

                <canvas
                  ref={canvasRef}
                  width={260}
                  height={36}
                  className="rounded bg-[#F7FBFD] border border-[#BBD6E0] w-full max-w-[260px]"
                />
              </div>

              {recordError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                  {recordError}
                </p>
              )}

              {recordedUrl && recordedBlob && !isRecording && (
                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Recording ready</p>
                      <p className="text-xs text-slate-500">
                        {recordingFilename} · {formatFileSize(recordedBlob.size)} · {formatSeconds(recordSeconds)}
                      </p>
                    </div>
                    {recordingDownloaded && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" /> Download initiated
                      </span>
                    )}
                  </div>
                  <audio controls src={recordedUrl} className="h-10 w-full max-w-xl" />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={downloadRecordedAudio}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B7185] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#07596B]"
                    >
                      <Download className="h-4 w-4" /> Download Recording
                    </button>
                    <span className="text-xs text-slate-600">
                      Your original audio stays available while this session remains open, even if transcription fails.
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Raw Speech Transcript / Notes */}
          {inputTab === 'text' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="omnivox-raw-input"
                  className="text-xs font-medium text-slate-700"
                >
                  Raw Speech Transcript (Bengali Unicode, English, Hindi, or Mixed Benglish)
                </label>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <label htmlFor="omnivox-source-label" className="text-xs text-slate-500 shrink-0">
                    Reference:
                  </label>
                  <input
                    id="omnivox-source-label"
                    type="text"
                    value={sourceLabel}
                    onChange={(e) => setSourceLabel(e.target.value)}
                    className="text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1 flex-1 sm:flex-none sm:w-52 min-w-0 focus:outline-none focus:border-[#1557C0]"
                  />
                </div>
              </div>

              <textarea
                id="omnivox-raw-input"
                rows={5}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="এখানে বাংলা, ইংরেজি বা মিশ্র (Benglish) লেকচার ট্রান্সক্রিপ্ট পেস্ট করুন..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 font-bengali focus:outline-none focus:border-[#1557C0] focus:ring-2 focus:ring-[#1557C0]/10 resize-y"
              />

              {/* Dossier Academic Presets */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs text-slate-500 mr-1">Dossier presets:</span>
                {SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setRawText(preset.text);
                      setUserRole(preset.role);
                      setLanguageMode(preset.languageMode);
                      setTranscriptMode(preset.mode);
                      setSourceLabel(preset.sourceLabel);
                    }}
                    className={`px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      sourceLabel === preset.sourceLabel
                        ? 'border-[#1557C0] bg-[#1557C0]/5 text-[#1557C0] font-medium'
                        : 'border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900 bg-white'
                    }`}
                  >
                    {preset.title}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Processing Parameter Bar */}
          <div className="flex flex-wrap items-end justify-between gap-4 pt-4 border-t border-slate-200">
            <div className="flex flex-wrap items-center gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600">User Role</label>
                <select
                  value={userRole}
                  onChange={(e) => setUserRole(e.target.value as UserRole)}
                  className="text-xs font-medium text-slate-800 bg-[#F7FBFD] border border-[#BBD6E0] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1557C0]"
                >
                  <option value="Faculty">Faculty</option>
                  <option value="Student">Student</option>
                  <option value="Researcher">Researcher</option>
                  <option value="Teaching Assistant">Teaching Assistant</option>
                  <option value="Content Creator">Content Creator</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600">Language Mode</label>
                <select
                  value={languageMode}
                  onChange={(e) => setLanguageMode(e.target.value as LanguageMode)}
                  className="text-xs font-medium text-slate-800 bg-[#F7FBFD] border border-[#BBD6E0] rounded-lg px-3 py-2 focus:outline-none focus:border-[#1557C0]"
                >
                  <option value="English">English</option>
                  <option value="Bengali">বাংলা (Bengali)</option>
                  <option value="Hindi">हिन्दी (Hindi)</option>
                  <option value="Mixed (Bengali+Eng)">Bengali + English (Mixed)</option>
                  <option value="Bengali → English">Bengali to English</option>
                  <option value="Hindi → English">Hindi to English</option>
                </select>
              </div>

              <div className="space-y-1">
                <span className="block text-xs font-medium text-slate-600">Transcript Style</span>
                <div className="flex items-center p-0.5 bg-[#D8EBF1] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setTranscriptMode('Clean')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      transcriptMode === 'Clean'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Clean
                  </button>
                  <button
                    type="button"
                    onClick={() => setTranscriptMode('Verbatim')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      transcriptMode === 'Verbatim'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Verbatim
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={isProcessing}
              onClick={handleProcess}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#1557C0] hover:bg-[#11469E] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  <Languages className="w-4 h-4" />
                  Process with OmniVox
                </>
              )}
            </button>
          </div>

          {errorMessage && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg border border-red-200 bg-red-50 text-red-800 text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-2">
                <p>{errorMessage}</p>
                {inputTab === 'record' && recordedBlob && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                    <p className="font-semibold">Your recording is safe.</p>
                    <p className="mt-0.5">Transcription could not be completed. You can download your audio or try again.</p>
                    <button
                      type="button"
                      onClick={downloadRecordedAudio}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
                    >
                      <Download className="h-3.5 w-3.5" /> Download Recording
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Loading Skeleton State */}
      {isProcessing && (
        <section className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-3 text-sm font-medium text-slate-800">
            <Loader2 className="w-4 h-4 animate-spin text-[#1557C0]" />
            <span>{processingStage || 'Processing bilingual audio and verifying Bengali Unicode...'}</span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
            <div className="space-y-3">
              <div className="h-4 w-40 bg-slate-200/80 rounded animate-pulse" />
              <div className="h-16 w-full bg-[#D8EBF1] rounded animate-pulse" />
              <div className="h-16 w-full bg-[#D8EBF1] rounded animate-pulse" />
            </div>
            <div className="space-y-3">
              <div className="h-4 w-40 bg-slate-200/80 rounded animate-pulse" />
              <div className="h-16 w-full bg-[#D8EBF1] rounded animate-pulse" />
              <div className="h-16 w-full bg-[#D8EBF1] rounded animate-pulse" />
            </div>
          </div>
        </section>
      )}

      {/* Empty State before first run */}
      {!isProcessing && !result && (
        <section className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl p-10 text-center space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Ready to convert Bengali–English speech into structured work
          </h2>
          <p className="text-sm text-slate-600 max-w-xl mx-auto">
            Upload a recording, record directly, or paste a transcript. OmniVox preserves the recognised source text and keeps any translation separate.
          </p>
        </section>
      )}

      {/* Processed Output Workbench */}
      {!isProcessing && result && (
        <div className="space-y-6">
          {/* Escalated Output View (Three-Part Strong Escalation) */}
          {result.status === 'Escalated' && (
            <section className="bg-white border border-red-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-red-700">
                <ShieldAlert className="w-5 h-5" />
                <h2 className="text-sm font-semibold">
                  OmniVox Guardrail Escalation Triggered
                </h2>
              </div>
              <p className="text-base text-slate-900 font-bengali leading-relaxed bg-red-50/60 border border-red-100 rounded-lg p-4">
                {result.escalationMessage}
              </p>
              {result.actionItems.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-slate-700">Recommended Next Steps</h3>
                  <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1">
                    {result.actionItems.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {/* Completed Bilingual Transcript & Structured Notes */}
          {result.status === 'Completed' && (
            <section id="omnivox-edit-sync" className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl overflow-hidden">
              {/* Summary Metadata Header + Export Actions */}
              <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 bg-[#E7F3F7] border-b border-[#C4DCE4]">
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-slate-900">{result.sourceLabel}</h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>Mode: {result.mode}</span>
                    <span aria-hidden="true">·</span>
                    <span>Detected: {result.detectedLanguages}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700 font-medium">Status: {result.status}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{result.createdAtIst} IST</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 no-print">
                  <button
                    type="button"
                    onClick={handleCopyMarkdown}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-[#F7FBFD] border border-[#BBD6E0] hover:border-slate-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedMd ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy MD
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadUtf8File(
                        `OmniVox_${result.sourceLabel.replace(/[^a-zA-Z0-9_-]+/g, '_')}.md`,
                        formatResultAsMarkdown(result),
                        'text/markdown;charset=utf-8'
                      )
                    }
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-[#F7FBFD] border border-[#BBD6E0] hover:border-slate-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .MD
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadUtf8File(
                        `OmniVox_${result.sourceLabel.replace(/[^a-zA-Z0-9_-]+/g, '_')}.txt`,
                        formatResultAsPlainText(result),
                        'text/plain;charset=utf-8'
                      )
                    }
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-[#F7FBFD] border border-[#BBD6E0] hover:border-slate-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .TXT
                  </button>
                  <button
                    type="button"
                    onClick={() => exportResultAsWordDoc(result, transcriptDisplay)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-[#F7FBFD] border border-[#BBD6E0] hover:border-slate-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Word .DOC
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-[#F7FBFD] border border-[#BBD6E0] hover:border-slate-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onLogToQc(result);
                      setLoggedFeedback(true);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1557C0] hover:bg-[#11469E] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    {loggedFeedback ? 'Logged to QC Sheet' : 'Log to QC Sheet'}
                  </button>
                </div>
              </div>

              {/* Dual-Column Strict Separation: Original Transcript vs Parallel English Translation */}
              <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 no-print">
                {/* Column 1: Original Transcript (Editable with Sync) */}
                <div className="p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        1. Original Transcript · Unaltered speech recognition
                      </h3>
                      <span className="text-xs text-slate-500 no-print">
                        ASR source text · AI translation and notes are separate
                      </span>
                    </div>
                    <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 no-print" role="group" aria-label="Transcript display format">
                      <button type="button" onClick={() => setTranscriptDisplay('timestamped')} aria-pressed={transcriptDisplay === 'timestamped'} className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${transcriptDisplay === 'timestamped' ? 'bg-white text-[#1557C0] shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>With timestamps</button>
                      <button type="button" onClick={() => setTranscriptDisplay('plain')} aria-pressed={transcriptDisplay === 'plain'} className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${transcriptDisplay === 'plain' ? 'bg-white text-[#1557C0] shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>Without timestamps</button>
                    </div>
                  </div>

                  {transcriptDisplay === 'timestamped' && (
                    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 border-b border-slate-200 px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <span>Timestamp</span><span>Transcript</span>
                    </div>
                  )}
                  {transcriptDisplay === 'timestamped' ? (
                    <div className="space-y-1">
                      {result.originalSegments.map((seg, idx) => {
                        const rows = splitTranscriptRows(seg.text, seg.timestamp);
                        return (
                          <div key={seg.id} className="rounded-xl border border-transparent p-3 hover:border-cyan-200 hover:bg-cyan-50/60">
                            {editingIndex === idx ? (
                              <div className="space-y-2">
                                <div className="flex flex-wrap gap-2">
                                  <input value={editDraftTimestamp} onChange={(e) => setEditDraftTimestamp(e.target.value)} className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs" aria-label="Timestamp" />
                                  <input value={editDraftSpeaker} onChange={(e) => setEditDraftSpeaker(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs" aria-label="Speaker" />
                                </div>
                                <textarea rows={4} value={editDraftText} onChange={(e) => setEditDraftText(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bengali" />
                                <div className="flex justify-end gap-2">
                                  <button type="button" onClick={() => setEditingIndex(null)} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
                                  <button type="button" disabled={isSyncingEdit} onClick={handleSaveAndSyncEdit} className="rounded-lg bg-[#1557C0] px-3 py-2 text-xs font-bold text-white disabled:opacity-60">Save & Sync</button>
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                {rows.map((row, rowIndex) => (
                                  <div key={rowIndex} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-3 py-1.5">
                                    <span className="pt-1 font-mono text-xs font-bold tabular-nums text-[#1557C0]">{row.timestamp}</span>
                                    <div>
                                      {rowIndex === 0 && <div className="mb-1 flex items-center justify-between">{(idx === 0 || result.originalSegments[idx - 1]?.speaker !== seg.speaker) && <span className="text-xs font-bold text-slate-700">{seg.speaker}</span>}<button type="button" onClick={() => beginEditSegment(idx)} className="text-xs font-bold text-[#1557C0] hover:underline"><Edit3 className="mr-1 inline h-3 w-3" />Edit</button></div>}
                                      <p className="text-[15px] leading-relaxed text-slate-950 font-bengali">{renderTranscriptTextWithInaudibleHighlight(row.text)}</p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {result.originalSegments.map((seg, idx) => (
                        <div key={seg.id} className="rounded-xl border border-slate-200 bg-white p-4">
                          <div className="mb-2 flex items-center justify-between gap-2">
                            {(idx === 0 || result.originalSegments[idx - 1]?.speaker !== seg.speaker) && <span className="text-xs font-bold text-slate-700">{seg.speaker}</span>}
                            <button type="button" onClick={() => beginEditSegment(idx)} className="text-xs font-bold text-[#1557C0] hover:underline"><Edit3 className="mr-1 inline h-3 w-3" />Edit</button>
                          </div>
                          {editingIndex === idx ? (
                            <div className="space-y-2">
                              <input value={editDraftSpeaker} onChange={(e) => setEditDraftSpeaker(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" aria-label="Speaker" />
                              <textarea rows={5} value={editDraftText} onChange={(e) => setEditDraftText(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-bengali" />
                              <div className="flex justify-end gap-2"><button type="button" onClick={() => setEditingIndex(null)} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button><button type="button" disabled={isSyncingEdit} onClick={handleSaveAndSyncEdit} className="rounded-lg bg-[#1557C0] px-3 py-2 text-xs font-bold text-white">Save & Sync</button></div>
                            </div>
                          ) : <p className="text-[15px] leading-relaxed text-slate-950 font-bengali">{renderTranscriptTextWithInaudibleHighlight(removeEmbeddedTimestamps(seg.text))}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Column 2: Parallel English Translation */}
                <div className="p-5 space-y-4 bg-slate-50/30">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      2. English Translation
                    </h3>
                    <span className="text-xs text-slate-500">
                      Strictly separated · 1:1 timestamp parity
                    </span>
                  </div>

                  <div className="space-y-3">
                    {result.englishSegments.map((seg, idx) => (
                      <div
                        key={seg.id}
                        className={`rounded-lg p-3 transition-colors print-break-avoid ${
                          recentlySyncedIndex === idx
                            ? 'bg-emerald-50 border border-emerald-200'
                            : 'border border-transparent'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs mb-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-medium text-[#1557C0] tabular-nums">
                              [{seg.timestamp}]
                            </span>
                            <span className="font-semibold text-slate-800">{seg.speaker}</span>
                          </div>
                          {recentlySyncedIndex === idx && (
                            <span className="flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Synced
                            </span>
                          )}
                        </div>
                        <p className="text-[15px] text-slate-800 leading-relaxed">
                          {renderTranscriptTextWithInaudibleHighlight(seg.text)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="print-only px-5 py-3">
                <h2 className="text-base font-bold mb-2">1. Original Transcript</h2>
                <table className="w-full border-collapse text-sm mb-6">
                  <thead><tr className="bg-slate-100">
                    {transcriptDisplay === 'timestamped' && <th className="border border-slate-400 p-2 text-left">Timestamp</th>}
                    <th className="border border-slate-400 p-2 text-left">Speaker</th>
                    <th className="border border-slate-400 p-2 text-left">Transcript</th>
                  </tr></thead>
                  <tbody>{result.originalSegments.flatMap((seg, segIndex) => (transcriptDisplay === 'timestamped' ? splitTranscriptRows(seg.text, seg.timestamp) : [{ timestamp: '', text: removeEmbeddedTimestamps(seg.text) }]).map((row, rowIndex) => (
                    <tr key={`print-original-${seg.id}-${rowIndex}`}>
                      {transcriptDisplay === 'timestamped' && <td className="border border-slate-300 p-2 align-top whitespace-nowrap">{row.timestamp}</td>}
                      <td className="border border-slate-300 p-2 align-top">{rowIndex === 0 && (segIndex === 0 || result.originalSegments[segIndex - 1]?.speaker !== seg.speaker) ? (seg.speaker || 'Speaker not identified') : ''}</td>
                      <td className="border border-slate-300 p-2 align-top font-bengali whitespace-pre-wrap">{row.text}</td>
                    </tr>
                  )))}</tbody>
                </table>
                {result.englishSegments.length > 0 && <>
                  <h2 className="text-base font-bold mb-2">2. English Translation</h2>
                  <table className="w-full border-collapse text-sm mb-6">
                    <thead><tr className="bg-slate-100">
                      {transcriptDisplay === 'timestamped' && <th className="border border-slate-400 p-2 text-left">Timestamp</th>}
                      <th className="border border-slate-400 p-2 text-left">Speaker</th>
                      <th className="border border-slate-400 p-2 text-left">Translation</th>
                    </tr></thead>
                    <tbody>{result.englishSegments.flatMap((seg, segIndex) => (transcriptDisplay === 'timestamped' ? splitTranscriptRows(seg.text, seg.timestamp) : [{ timestamp: '', text: removeEmbeddedTimestamps(seg.text) }]).map((row, rowIndex) => (
                      <tr key={`print-english-${seg.id}-${rowIndex}`}>
                        {transcriptDisplay === 'timestamped' && <td className="border border-slate-300 p-2 align-top whitespace-nowrap">{row.timestamp}</td>}
                        <td className="border border-slate-300 p-2 align-top">{rowIndex === 0 && (segIndex === 0 || result.englishSegments[segIndex - 1]?.speaker !== seg.speaker) ? (seg.speaker || 'Speaker not identified') : ''}</td>
                        <td className="border border-slate-300 p-2 align-top whitespace-pre-wrap">{row.text}</td>
                      </tr>
                    )))}</tbody>
                  </table>
                </>}
              </div>

              {/* Section 3: Structured Work Output */}
              <div className="border-t border-slate-200 p-5 space-y-5">
                <h3 className="text-sm font-semibold text-slate-900">
                  3. Structured Work Output (Key Notes & Action Items)
                </h3>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Core Summary */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-semibold text-slate-600">Core Summary</h4>
                    {result.coreSummary.length > 0 ? (
                      <ul className="space-y-2 text-sm text-slate-800 font-bengali">
                        {result.coreSummary.map((bullet, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="text-[#1557C0] font-mono text-xs mt-1">
                              0{i + 1}.
                            </span>
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-slate-500">No summary extracted.</p>
                    )}
                  </div>

                  {/* Key Concepts / Bilingual Glossary */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-semibold text-slate-600">
                      Key Concepts / Bilingual Glossary
                    </h4>
                    {result.keyConcepts.length > 0 ? (
                      <dl className="space-y-2.5 text-sm">
                        {result.keyConcepts.map((kc, i) => (
                          <div key={i} className="pb-2 border-b border-slate-100 last:border-0">
                            <dt className="font-semibold text-slate-900 font-bengali">
                              {kc.term}
                            </dt>
                            <dd className="text-xs text-slate-600 font-bengali mt-0.5">
                              {kc.explanation}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p className="text-xs text-slate-500">No key terms identified.</p>
                    )}
                  </div>

                  {/* Action Items & Self-Check Study Prompts */}
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold text-slate-600">
                        Grounded Action Items
                      </h4>
                      {result.actionItems.length > 0 ? (
                        <ul className="space-y-1.5 text-sm text-slate-800 font-bengali">
                          {result.actionItems.map((act, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className="text-slate-400 mt-0.5">•</span>
                              <span>{act}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-slate-500">
                          No explicit action items stated in the recording.
                        </p>
                      )}
                    </div>

                    {result.studyPrompts.length > 0 && (
                      <div className="space-y-2 pt-3 border-t border-slate-100">
                        <h4 className="text-xs font-semibold text-slate-600">
                          Self-Check Study Prompts
                        </h4>
                        <ol className="space-y-1.5 text-xs text-slate-700 font-bengali list-decimal pl-4">
                          {result.studyPrompts.map((q, i) => (
                            <li key={i}>{q}</li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Grounded Follow-Up Q&A & Guardrail Verification Console */}
          {result.status === 'Completed' && (
            <section id="omnivox-ask" className="bg-[#F7FBFD] border border-[#BBD6E0] rounded-xl p-5 space-y-4 no-print">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Ask from this transcript
                  </h3>
                  <p className="text-xs text-slate-500">
                    Ask a question about what was said in this recording or transcript.
                  </p>
                </div>
              </div>

              {askHistory.length > 0 && (
                <div className="space-y-3">
                  {askHistory.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 p-3.5 space-y-2 bg-slate-50/50"
                    >
                      <p className="text-xs font-semibold text-slate-700 font-bengali">
                        Prompt: {item.question}
                      </p>
                      <p className="text-sm text-slate-900 font-bengali leading-relaxed">
                        {item.response.answer}
                      </p>
                      <p className="text-[11px] font-bold text-emerald-700">Answer based on the transcript</p>
                    </div>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAskFollowUp();
                }}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
              >
                <input
                  type="text"
                  value={askQuestion}
                  onChange={(e) => setAskQuestion(e.target.value)}
                  placeholder="Ask a question about this transcript…"
                  className="flex-1 min-w-0 text-sm font-bengali bg-[#F7FBFD] border border-[#BBD6E0] rounded-lg px-3.5 py-2 focus:outline-none focus:border-[#1557C0]"
                />
                <button
                  type="submit"
                  disabled={isAsking || !askQuestion.trim()}
                  className="flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1557C0] hover:bg-[#11469E] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isAsking ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Ask OmniVox
                </button>
              </form>
            </section>
          )}
        </div>
      )}
    </div>
  );
};