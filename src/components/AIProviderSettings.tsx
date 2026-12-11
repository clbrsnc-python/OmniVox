
import { useEffect, useState, type FormEvent } from 'react';

import {
  AI_PROVIDERS,
  type AIProvider,
} from '../types/aiProviders.ts';

import {
  vaultExists,
  createVault,
  unlockVault,
  saveProviderKey,
  listConfiguredProviders,
  removeProviderKey,
  clearActiveVaultEncryptionKey,
  getActiveVaultEncryptionKey,
} from '../utils/secureKeyVault.ts';

interface ProviderOverview {
  logo: string;
  context: string;
  audio: string;
  free: string;
  note: string;
  usageUrl: string;
}
const PROVIDER_OVERVIEW: Record<AIProvider, ProviderOverview> = {
  gemini: {
    logo: 'https://cdn.simpleicons.org/google',
    context: '1 million tokens (Gemini 2.5 Flash)',
    audio: '≈500 minutes per request, theoretical context maximum',
    free: 'Free tier available for selected models',
    note: 'This is one-request context capacity, not a daily/monthly quota. Actual free request limits vary by model and region.',
    usageUrl: 'https://ai.google.dev/gemini-api/docs/rate-limits',
  },
  groq: {
    logo: 'https://cdn.simpleicons.org/groq',
    context: 'Depends on the selected text model',
    audio: '≈26 min per 25 MB file at 128 kbps',
    free: 'Free plan available',
    note: 'Minutes depend on audio format/bitrate. Groq publishes model-specific request limits; check your console for your account allowance.',
    usageUrl: 'https://console.groq.com/docs/speech-to-text',
  },
  openai: {
    logo: 'https://cdn.simpleicons.org/openai',
    context: '≈1.05M tokens (GPT-4.1 mini)',
    audio: '≈166 min per US$1 at $0.006/min',
    free: 'Pay-as-you-go API; no standard free quota',
    note: 'API billing is separate from ChatGPT. Audio estimate excludes text processing and taxes.',
    usageUrl: 'https://developers.openai.com/api/docs/pricing',
  },
  claude: {
    logo: 'https://cdn.simpleicons.org/anthropic',
    context: '200K tokens (Claude Sonnet 4.5)',
    audio: 'Text only · no audio transcription in OmniVox',
    free: 'Pay-as-you-go API; no standard free quota',
    note: 'Claude is available in OmniVox for text processing only.',
    usageUrl: 'https://docs.anthropic.com/en/docs/about-claude/pricing',
  },
};

interface AIProviderSettingsProps { onContinue?: () => void; }

export default function AIProviderSettings({ onContinue }: AIProviderSettingsProps) {
  const [hasVault, setHasVault] = useState(false);
  const [encryptionKey, setEncryptionKey] = useState<CryptoKey | null>(null);
  const [configuredProviders, setConfiguredProviders] = useState<AIProvider[]>([]);

  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<AIProvider>('gemini');

  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const isUnlocked = encryptionKey !== null;

  async function refreshVaultStatus() {
    try {
      const exists = await vaultExists();
      setHasVault(exists);
      const activeKey = getActiveVaultEncryptionKey();
      if (activeKey) setEncryptionKey(activeKey);

      if (exists) {
        const providers = await listConfiguredProviders();
        setConfiguredProviders(providers);
      } else {
        setConfiguredProviders([]);
      }
    } catch {
      setError('Unable to access secure browser storage.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshVaultStatus();
  }, []);

  function clearMessages() {
    setMessage('');
    setError('');
  }

  async function handleCreateVault(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearMessages();

    if (passphrase.length < 12) {
      setError('Your master passphrase must contain at least 12 characters.');
      return;
    }

    if (passphrase !== confirmPassphrase) {
      setError('The two passphrases do not match.');
      return;
    }

    try {
      await createVault(passphrase);
      const key = await unlockVault(passphrase);

      setEncryptionKey(key);
      setHasVault(true);
      setConfiguredProviders([]);

      setPassphrase('');
      setConfirmPassphrase('');

      setMessage('Your encrypted API key vault has been created and unlocked. Add your first provider key.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create the vault.');
    }
  }

  async function handleUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearMessages();

    if (!passphrase) {
      setError('Enter your master passphrase.');
      return;
    }

    try {
      const providers = await listConfiguredProviders();
      const key = await unlockVault(passphrase);

      setEncryptionKey(key);
      setConfiguredProviders(providers);
      setPassphrase('');

      setMessage('Your saved API keys are unlocked for this browser session.');
    } catch {
      setError('Unable to unlock the vault. Check your master passphrase.');
    }
  }

  function handleLock() {
    clearActiveVaultEncryptionKey();
    setEncryptionKey(null);
    setApiKey('');
    setPassphrase('');
    setConfirmPassphrase('');
    clearMessages();
    setMessage('The vault is locked. Your encryption key has been cleared from application memory.');
  }

  async function handleSaveProviderKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearMessages();

    if (!encryptionKey) {
      setError('Unlock your vault before connecting a provider.');
      return;
    }

    const cleanKey = apiKey.trim();
    if (!cleanKey) {
      setError('Enter an API key.');
      return;
    }

    setIsVerifying(true);
    try {
      const response = await fetch('/api/omnivox/verify-provider', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: selectedProvider, apiKey: cleanKey }),
        cache: 'no-store',
      });
      const result = await response.json() as { ok?: boolean; error?: string };

      if (!response.ok || !result.ok) {
        throw new Error(result.error || 'The provider could not verify this API key.');
      }

      await saveProviderKey(selectedProvider, cleanKey, encryptionKey);
      const providers = await listConfiguredProviders();
      setConfiguredProviders(providers);
      setApiKey('');
      setShowApiKey(false);
      setMessage(`${AI_PROVIDERS[selectedProvider].name} verified and saved in encrypted browser storage.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify this API key.');
    } finally {
      setIsVerifying(false);
    }
  }

  async function handleRemoveProvider(provider: AIProvider) {
    const confirmed = window.confirm(
      `Remove the saved ${AI_PROVIDERS[provider].name} API key from this browser?`
    );

    if (!confirmed) return;

    clearMessages();

    try {
      await removeProviderKey(provider);
      const providers = await listConfiguredProviders();
      setConfiguredProviders(providers);

      setMessage(`${AI_PROVIDERS[provider].name} API key removed.`);
    } catch {
      setError('Unable to remove this provider key.');
    }
  }


  if (loading) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <p className="text-sm text-slate-600">Checking secure API key storage...</p>
      </section>
    );
  }

  return (
    <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-cyan-700">
            YOUR PROVIDER CONNECTIONS
          </p>
          <h2 className="mt-2 text-2xl font-bold text-slate-900">
            Choose a provider
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Select a service and connect your own key. No shared or owner-funded key is used.
          </p>
        </div>

        <span
          className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
            isUnlocked && configuredProviders.length > 0
              ? 'bg-emerald-100 text-emerald-800'
              : configuredProviders.length > 0
                ? 'bg-amber-100 text-amber-800'
                : 'bg-slate-100 text-slate-700'
          }`}
        >
          {isUnlocked && configuredProviders.length > 0
            ? 'Ready to use'
            : configuredProviders.length > 0
              ? `${configuredProviders.length} key(s) saved · locked`
              : 'No key saved yet'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Object.values(AI_PROVIDERS).map((provider) => {
          const info = PROVIDER_OVERVIEW[provider.id];
          const selected = selectedProvider === provider.id;
          const connected = configuredProviders.includes(provider.id);
          return (
            <button key={provider.id} type="button" onClick={() => setSelectedProvider(provider.id)} aria-pressed={selected} className={`group rounded-2xl border p-4 text-left transition-all ${selected ? 'border-cyan-500 bg-cyan-50 shadow-lg shadow-cyan-900/10 ring-2 ring-cyan-100' : 'border-slate-200 bg-white hover:-translate-y-0.5 hover:border-cyan-300 hover:shadow-md'}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <img src={info.logo} alt="" className="h-9 w-9 rounded-xl bg-white p-1.5 shadow-sm" />
                  <div>
                    <p className="text-sm font-extrabold text-slate-900">{provider.name}</p>
                    <p className="text-[10px] text-slate-500">{provider.capabilities.includes('audio-transcription') ? 'Audio + Text' : 'Text only'}</p>
                  </div>
                </div>
                {connected && <span className="rounded-full bg-emerald-100 px-2 py-1 text-[9px] font-bold text-emerald-800">SAVED</span>}
              </div>
              <div className="mt-3 space-y-1.5">
                <p className="text-[11px] font-bold text-cyan-800">{info.free}</p>
                <p className="text-[11px] leading-4 text-slate-700"><strong>Context:</strong> {info.context}</p>
                <p className="text-[11px] leading-4 text-slate-700"><strong>Audio estimate:</strong> {info.audio}</p>
                <p className="text-[10px] leading-4 text-slate-500">{info.note}</p>
              </div>
              <p className={`mt-3 text-[10px] font-extrabold uppercase tracking-wider ${selected ? 'text-cyan-800' : 'text-slate-400'}`}>{selected ? 'Selected provider ✓' : 'Select provider →'}</p>
            </button>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white/80 px-4 py-3 text-[11px] leading-5 text-slate-600">
        <strong>How to read these estimates:</strong> context size is the maximum material a model can consider in one request, not a free monthly allowance. Audio-minute figures are based on published rate limits or token conversion and are indicative, not guaranteed. Provider limits can change and your account's dashboard is authoritative.
      </div>

      {message && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {message}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {!hasVault && (
        <div className="rounded-2xl border border-cyan-200 bg-cyan-50/60 p-5">
          <h3 className="text-lg font-bold text-slate-900">
            A quick private setup
          </h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Create a master passphrase. It will be used to encrypt your
            provider API keys in this browser.
          </p>

          <form onSubmit={handleCreateVault} className="mt-5 space-y-4">
            <div>
              <label htmlFor="vault-passphrase" className="mb-1 block text-sm font-semibold text-slate-700">
                Private vault password
              </label>
              <input
                id="vault-passphrase"
                type="password"
                autoComplete="new-password"
                value={passphrase}
                onChange={(event) => setPassphrase(event.target.value)}
                minLength={12}
                required
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100"
                placeholder="At least 12 characters"
              />
            </div>

            <div>
              <label htmlFor="confirm-passphrase" className="mb-1 block text-sm font-semibold text-slate-700">
                Confirm private password
              </label>
              <input
                id="confirm-passphrase"
                type="password"
                autoComplete="new-password"
                value={confirmPassphrase}
                onChange={(event) => setConfirmPassphrase(event.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100"
                placeholder="Enter it again"
              />
            </div>

            <button
              type="submit"
              className="rounded-xl bg-cyan-700 px-5 py-3 text-sm font-semibold text-white hover:bg-cyan-800"
            >
              Continue
            </button>
          </form>
        </div>
      )}

      {hasVault && !isUnlocked && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5">
          <h3 className="text-lg font-bold text-slate-900">
            Welcome back
          </h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Enter the private vault password you created for this device.
          </p>

          <form onSubmit={handleUnlock} className="mt-5 space-y-4">
            <input
              type="password"
              autoComplete="current-password"
              value={passphrase}
              onChange={(event) => setPassphrase(event.target.value)}
              required
              aria-label="Master passphrase"
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100"
              placeholder="Master passphrase"
            />

            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Continue
            </button>
          </form>


        </div>
      )}

      {isUnlocked && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
            <div>
              <p className="text-sm font-semibold text-slate-800">
                Your saved API keys are protected
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Your Studio stays accessible without this password. It is requested only when you need to unlock a saved key.
              </p>
            </div>

            <button
              type="button"
              onClick={handleLock}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Lock
            </button>
          </div>

          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Connect an AI provider
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Select a provider and save your own API key.
            </p>

            <form onSubmit={handleSaveProviderKey} className="mt-4 space-y-4">
              <div className="rounded-xl border border-cyan-200 bg-cyan-50/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-800">
                    Get your {AI_PROVIDERS[selectedProvider].name} API key
                  </p>
                  <a
                    href={AI_PROVIDERS[selectedProvider].keyHelpUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm font-semibold text-cyan-800 underline"
                  >
                    Open official key page ↗
                  </a>
                </div>
                <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm leading-5 text-slate-700">
                  {selectedProvider === 'gemini' && <>
                    <li>Sign in to Google AI Studio.</li>
                    <li>Open <strong>Get API key</strong> / API keys.</li>
                    <li>Create a key, then copy it securely.</li>
                  </>}
                  {selectedProvider === 'groq' && <>
                    <li>Sign in to the Groq Console.</li>
                    <li>Open <strong>API Keys</strong> and choose Create API Key.</li>
                    <li>Name the key, create it and copy it securely.</li>
                  </>}
                  {selectedProvider === 'openai' && <>
                    <li>Sign in to the OpenAI API Platform.</li>
                    <li>Open your project's <strong>API Keys</strong> settings.</li>
                    <li>Create a secret key and copy it immediately.</li>
                  </>}
                  {selectedProvider === 'claude' && <>
                    <li>Sign in to the Anthropic Console.</li>
                    <li>Open <strong>Settings → API keys</strong>.</li>
                    <li>Create a key and copy it securely.</li>
                  </>}
                </ol>
                <p className="mt-3 text-xs leading-5 text-slate-600">
                  API access is subject to provider pricing and limits. OpenAI API billing is separate from ChatGPT.
                  OpenAI API usage is billed separately from a ChatGPT subscription.
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Supports: {AI_PROVIDERS[selectedProvider].capabilities.join(' · ')}
                </p>
                <a href={PROVIDER_OVERVIEW[selectedProvider].usageUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-cyan-800 underline">View official limits & pricing ↗</a>
              </div>

              <div>
                <label htmlFor="provider-api-key" className="mb-1 block text-sm font-semibold text-slate-700">
                  API key
                </label>
                <div className="flex gap-2">
                  <input
                    id="provider-api-key"
                    type={showApiKey ? 'text' : 'password'}
                    autoComplete="off"
                    spellCheck={false}
                    value={apiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                    required
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100"
                    placeholder="Paste your provider API key"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((visible) => !visible)}
                    className="rounded-xl border border-slate-300 px-3 text-sm font-medium text-slate-700"
                  >
                    {showApiKey ? 'Hide' : 'Show'}
                  </button>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  The key is encrypted before it is saved. It is not displayed
                  again after saving.
                </p>
              </div>

              <button
                type="submit"
                disabled={isVerifying}
                className="rounded-xl bg-cyan-700 px-5 py-3 text-sm font-semibold text-white hover:bg-cyan-800 disabled:cursor-wait disabled:opacity-60"
              >
                {isVerifying ? 'Verifying with provider…' : 'Verify & Save Key'}
              </button>
            </form>
          </div>

          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Configured providers
            </h3>

            {configuredProviders.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">
                No provider keys have been saved yet.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {configuredProviders.map((provider) => (
                  <div
                    key={provider}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"
                  >
                    <div>
                      <p className="font-semibold text-slate-800">
                        {AI_PROVIDERS[provider].name}
                      </p>
                      <p className="mt-1 text-xs text-emerald-700">
                        API key saved · encrypted
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleRemoveProvider(provider)}
                      className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      Remove key
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {isUnlocked && configuredProviders.length > 0 && onContinue && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <p className="text-sm font-semibold text-emerald-900">You’re connected. Your Studio is ready.</p>
          <p className="mt-1 text-sm text-emerald-800">{configuredProviders.length} AI provider{configuredProviders.length === 1 ? '' : 's'} connected. You can add more later from settings.</p>
          <button type="button" onClick={onContinue} className="mt-4 rounded-xl bg-[#087F8C] px-6 py-3 text-sm font-bold text-white hover:bg-[#066B76]">Enter OmniVox Studio →</button>
        </div>
      )}

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <h3 className="text-sm font-bold text-amber-900">
          Your keys, your control
        </h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-amber-900">
          <li>Your API keys are encrypted before being saved in this browser.</li>
          <li>Your private vault password is not stored.</li>
          <li>If you forget the private password, saved keys cannot be recovered.</li>
          <li>Clearing browser site data may permanently erase the saved vault.</li>
          <li>For verification and AI processing, the key is sent temporarily to OmniVox over HTTPS; it is not stored on the server.</li>
          <li>The password protects API keys only; it does not store transcripts or workspace session data.</li>
        </ul>
      </div>
    </section>
  );
}
