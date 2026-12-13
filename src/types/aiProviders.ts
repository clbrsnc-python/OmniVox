
export type AIProvider = 'gemini' | 'groq';

export type AIProviderCapability =
  | 'audio-transcription'
  | 'text-processing';

export interface AIProviderDefinition {
  id: AIProvider;
  name: string;
  description: string;
  capabilities: AIProviderCapability[];
  defaultTextModel: string;
  defaultAudioModel?: string;
  website: string;
  keyHelpUrl: string;
}

export const AI_PROVIDERS: Record<AIProvider, AIProviderDefinition> = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    description: 'Audio transcription and structured AI processing.',
    capabilities: ['audio-transcription', 'text-processing'],
    defaultTextModel: 'gemini-3.5-flash-lite',
    defaultAudioModel: 'gemini-3.5-flash-lite',
    website: 'https://ai.google.dev/',
    keyHelpUrl: 'https://aistudio.google.com/app/apikey',
  },

  groq: {
    id: 'groq',
    name: 'Groq',
    description: 'Fast audio transcription and text processing.',
    capabilities: ['audio-transcription', 'text-processing'],
    defaultTextModel: 'llama-3.3-70b-versatile',
    defaultAudioModel: 'whisper-large-v3',
    website: 'https://groq.com/',
    keyHelpUrl: 'https://console.groq.com/keys',
  },

};

export interface OmniVoxAISettings {
  audioProvider: AIProvider;
  audioModel: string;
  textProvider: AIProvider;
  textModel: string;
}

export const DEFAULT_AI_SETTINGS: OmniVoxAISettings = {
  audioProvider: 'gemini',
  audioModel: AI_PROVIDERS.gemini.defaultAudioModel!,
  textProvider: 'gemini',
  textModel: AI_PROVIDERS.gemini.defaultTextModel,
};

export interface EncryptedProviderKey {
  provider: AIProvider;
  ciphertext: string;
  iv: string;
  updatedAt: string;
}

export interface EncryptedKeyVault {
  version: 1;
  salt: string;
  verifier?: { ciphertext: string; iv: string };
  entries: EncryptedProviderKey[];
  updatedAt: string;
}
