import {
  buildDurationEscalationResult,
  createOmniVoxAiClient,
  formatGeminiError,
  MAX_AUDIO_DURATION_SECONDS,
  transcribeAudioWithSafeguards,
} from '../../../src/shared/omnivoxEngine.ts';
import type { LanguageMode, TranscriptMode, UserRole } from '../../../src/types/omnivox.ts';
import { jsonResponse, type PagesContext } from '../../_shared/cf.ts';

const MAX_CF_AUDIO_BYTES = 25 * 1024 * 1024; // 25 MB safety cap for Workers memory

export async function onRequestPost(context: PagesContext): Promise<Response> {
  try {
    const audioKey = context.request.headers.get('X-OmniVox-Provider-Key') || '';
    const textKey = context.request.headers.get('X-OmniVox-Text-Key') || '';
    const formData = await context.request.formData();

    const audioEntry = formData.get('audio');
    if (!audioEntry || typeof audioEntry === 'string') {
      return jsonResponse({ error: 'No audio file uploaded.' }, 400);
    }

    const mode = (formData.get('mode') === 'Verbatim' ? 'Verbatim' : 'Clean') as TranscriptMode;
    const languageMode = ((formData.get('languageMode') as string) ||
      'Mixed (Bengali+Eng)') as LanguageMode;
    const userRole = ((formData.get('userRole') as string) || 'Faculty') as UserRole;
    const sourceType = (formData.get('sourceType') === 'recording' ? 'recording' : 'audio') as
      | 'audio'
      | 'recording';
    const durationSeconds = Number(formData.get('durationSeconds') || 0);
    const sourceLabel = audioEntry.name || 'Voice_Clip.webm';
    const audioProvider = String(formData.get('audioProvider') || '') as 'gemini' | 'groq' | 'openai';
    const isVideoUpload = audioEntry.type.startsWith('video/');
    const audioModel = String(formData.get('audioModel') || '');
    const textProvider = String(formData.get('textProvider') || '') as 'gemini' | 'groq' | 'openai' | 'claude';
    const textModel = String(formData.get('textModel') || '');

    if (isVideoUpload && audioProvider !== 'gemini') {
      return jsonResponse({ error: 'This is a video file. Direct video transcription currently requires a Gemini video-capable model. For Groq or OpenAI Whisper, upload an audio-only file.' }, 400);
    }

    if (!audioKey || !textKey || !['gemini', 'groq', 'openai'].includes(audioProvider) || !['gemini', 'groq', 'openai', 'claude'].includes(textProvider) || !audioModel || !textModel) {
      return jsonResponse({ error: 'Unlock your vault and select connected audio and text providers with models.' }, 401);
    }
    const ai = createOmniVoxAiClient(audioKey, audioProvider, audioModel);
    const textAi = createOmniVoxAiClient(textKey, textProvider, textModel);

    if (durationSeconds > MAX_AUDIO_DURATION_SECONDS) {
      return jsonResponse(
        buildDurationEscalationResult({
          sourceLabel,
          sourceType,
          userRole,
          languageMode,
          mode,
          durationSeconds,
        }),
        200
      );
    }

    if (audioEntry.size > MAX_CF_AUDIO_BYTES) {
      return jsonResponse(
        {
          error:
            'Audio file exceeds 25 MB Cloudflare Pages Function limit. Compress to .m4a/.mp3 or split into 5–10 minute segments.',
        },
        413
      );
    }

    const buffer = await audioEntry.arrayBuffer();
    const audioBytes = new Uint8Array(buffer);

    const result = await transcribeAudioWithSafeguards(ai, {
      audioBytes,
      mimeType: audioEntry.type || 'audio/mp3',
      mode,
      languageMode,
      userRole,
      sourceLabel,
      sourceType,
      groqApiKey: audioKey,
      audioProvider,
      audioModel,
      textAi,
      textModel,
    });

    return jsonResponse(result, 200);
  } catch (err) {
    const formatted = formatGeminiError(err);
    return jsonResponse({ error: formatted.message }, formatted.status);
  }
}
