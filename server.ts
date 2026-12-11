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
      const ai = createOmniVoxAiClient(process.env.GEMINI_API_KEY);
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
        groqApiKey: process.env.GROQ_API_KEY,
      });

      return res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/omnivox/process-text', async (req, res) => {
    try {
      const ai = createOmniVoxAiClient(process.env.GEMINI_API_KEY);
      const { text, mode, languageMode, userRole, sourceLabel } = req.body as {
        text?: string;
        mode?: TranscriptMode;
        languageMode?: LanguageMode;
        userRole?: UserRole;
        sourceLabel?: string;
      };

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
      });

      return res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/omnivox/sync-edit', async (req, res) => {
    try {
      const ai = createOmniVoxAiClient(process.env.GEMINI_API_KEY);
      const body = req.body as {
        originalSegments: TranscriptSegment[];
        englishSegments: TranscriptSegment[];
        editedIndex: number;
        languageMode: LanguageMode;
      };

      if (
        !Array.isArray(body.originalSegments) ||
        body.editedIndex < 0 ||
        body.editedIndex >= body.originalSegments.length
      ) {
        return res.status(400).json({ error: 'Invalid segment edit payload.' });
      }

      const synced = await runSyncEdit(ai, body);
      return res.json(synced);
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/omnivox/ask', async (req, res) => {
    try {
      const ai = createOmniVoxAiClient(process.env.GEMINI_API_KEY);
      const { question, transcriptContext } = req.body as {
        question?: string;
        transcriptContext?: string;
      };

      if (!question || !question.trim()) {
        return res.status(400).json({ error: 'Please enter a question or test prompt.' });
      }

      const answer = await runAskGuardrail(ai, { question, transcriptContext });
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
