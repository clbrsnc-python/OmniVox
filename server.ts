import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { formatIstTimestamp } from './src/server/bengaliSafeguard.ts';
import {
  buildDurationEscalationResult,
  createOmniVoxAiClient,
  formatGeminiError,
  MAX_AUDIO_DURATION_SECONDS,
  runAskGuardrail,
  runStructuredOmniVoxPipeline,
  runSyncEdit,
  transcribeAudioWithSafeguards,
} from './src/shared/omnivoxEngine.ts';
import type {
  LanguageMode,
  TranscriptMode,
  TranscriptSegment,
  UserRole,
} from './src/types/omnivox.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 100 * 1024 * 1024, // 100 MB cap
  },
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, runtime: 'express', timestampIst: formatIstTimestamp() });
  });

  app.post('/api/omnivox/process-audio', upload.single('audio'), async (req, res) => {
    try {
      const audioKey = String(req.headers['x-omnivox-provider-key'] || '');
      const textKey = String(req.headers['x-omnivox-text-key'] || '');
      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: 'No audio file uploaded.' });
      }

      const mode = (req.body.mode === 'Verbatim' ? 'Verbatim' : 'Clean') as TranscriptMode;
      const languageMode = (req.body.languageMode || 'Mixed (Bengali+Eng)') as LanguageMode;
      const userRole = (req.body.userRole || 'Faculty') as UserRole;
      const sourceType = (req.body.sourceType === 'recording' ? 'recording' : 'audio') as
        | 'audio'
        | 'recording';
      const durationSeconds = Number(req.body.durationSeconds || 0);
      const sourceLabel = file.originalname || 'Voice_Clip.webm';
      const audioProvider = req.body.audioProvider as 'gemini' | 'groq' | 'openai';
      const audioModel = String(req.body.audioModel || '');
      const textProvider = req.body.textProvider as 'gemini' | 'groq' | 'openai' | 'claude';
      const textModel = String(req.body.textModel || '');
      if (!audioKey || !textKey || !['gemini', 'groq', 'openai'].includes(audioProvider) || !['gemini', 'groq', 'openai', 'claude'].includes(textProvider) || !audioModel || !textModel) return res.status(401).json({ error: 'Unlock your vault and select connected audio and text providers with models.' });
      const ai = createOmniVoxAiClient(audioKey, audioProvider, audioModel);
      const textAi = createOmniVoxAiClient(textKey, textProvider, textModel);

      if (durationSeconds > MAX_AUDIO_DURATION_SECONDS) {
        return res.json(
          buildDurationEscalationResult({
            sourceLabel,
            sourceType,
            userRole,
            languageMode,
            mode,
            durationSeconds,
          })
        );
      }

      const result = await transcribeAudioWithSafeguards(ai, {
        audioBytes: new Uint8Array(file.buffer),
        mimeType: file.mimetype || 'audio/mp3',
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

      return res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/omnivox/process-text', async (req, res) => {
    try {
      const { text, mode, languageMode, userRole, sourceLabel, provider, model } = req.body as {
        text?: string;
        mode?: TranscriptMode;
        languageMode?: LanguageMode;
        userRole?: UserRole;
        sourceLabel?: string;
        provider?: 'gemini' | 'groq' | 'openai' | 'claude';
        model?: string;
      };
      const apiKey = String(req.headers['x-omnivox-provider-key'] || '');
      if (!apiKey || !provider || !model) return res.status(401).json({ error: 'Unlock your API key vault and select a connected text provider and model.' });
      const ai = createOmniVoxAiClient(apiKey, provider, model);

      if (!text || !text.trim()) {
        return res.status(400).json({ error: 'Please provide raw speech text or a transcript.' });
      }

      const result = await runStructuredOmniVoxPipeline(ai, {
        sourceTranscript: text.trim().normalize('NFC'),
        mode: mode === 'Verbatim' ? 'Verbatim' : 'Clean',
        languageMode: languageMode || 'Mixed (Bengali+Eng)',
        userRole: userRole || 'Faculty',
        sourceLabel: sourceLabel || 'Raw_Transcript_Input.txt',
        sourceType: 'text',
        model,
      });

      return res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/omnivox/sync-edit', async (req, res) => {
    try {
      const body = req.body as {
        originalSegments: TranscriptSegment[];
        englishSegments: TranscriptSegment[];
        editedIndex: number;
        languageMode: LanguageMode;
        provider?: 'gemini' | 'groq' | 'openai' | 'claude';
        model?: string;
      };
      const apiKey = String(req.headers['x-omnivox-provider-key'] || '');
      if (!apiKey || !body.provider || !body.model) return res.status(401).json({ error: 'Unlock your API key vault and select a connected text provider and model.' });
      const ai = createOmniVoxAiClient(apiKey, body.provider, body.model);

      if (
        !Array.isArray(body.originalSegments) ||
        body.editedIndex < 0 ||
        body.editedIndex >= body.originalSegments.length
      ) {
        return res.status(400).json({ error: 'Invalid segment edit payload.' });
      }

      const synced = await runSyncEdit(ai, { ...body, model: body.model });
      return res.json(synced);
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/omnivox/ask', async (req, res) => {
    try {
      const { question, transcriptContext, provider, model } = req.body as {
        question?: string;
        transcriptContext?: string;
        provider?: 'gemini' | 'groq' | 'openai' | 'claude';
        model?: string;
      };
      const apiKey = String(req.headers['x-omnivox-provider-key'] || '');
      if (!apiKey || !provider || !model) return res.status(401).json({ error: 'Unlock your API key vault and select a connected text provider and model.' });
      const ai = createOmniVoxAiClient(apiKey, provider, model);

      if (!question || !question.trim()) {
        return res.status(400).json({ error: 'Please enter a question or test prompt.' });
      }

      const answer = await runAskGuardrail(ai, { question, transcriptContext, model });
      return res.json(answer);
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OmniVox server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start OmniVox server:', err);
  process.exit(1);
});
