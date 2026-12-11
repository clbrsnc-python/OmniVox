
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
  destroyVault,
} from '../utils/secureKeyVault.ts';

export default function AIProviderSettings() {
  const [hasVault, setHasVault] = useState(false);
  const [encryptionKey, setEncryptionKey] = useState<CryptoKey | null>(null);
  const [configuredProviders, setConfiguredProviders] = useState<AIProvider[]>([]);

  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<AIProvider>('gemini');

  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const isUnlocked = encryptionKey !== null;

  async function refreshVaultStatus() {
    try {
      const exists = await vaultExists();
      setHasVault(exists);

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

      // The current vault implementation cannot validate a passphrase
      // when the vault contains no provider keys.
      if (providers.length === 0) {
        setError(
          'This vault has no saved provider keys, so the current vault version cannot verify the passphrase. Because there are no saved keys, you can delete this empty vault and create it again.'
        );
        return;
      }

      const key = await unlockVault(passphrase);

      setEncryptionKey(key);
      setConfiguredProviders(providers);
      setPassphrase('');

      setMessage('Your API key vault is unlocked.');
    } catch {
      setError('Unable to unlock the vault. Check your master passphrase.');
    }
  }

  function handleLock() {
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
      setError('Unlock your vault before saving a provider key.');
      return;
    }

    if (!apiKey.trim()) {
      setError('Enter an API key.');
      return;
    }

    try {
      await saveProviderKey(selectedProvider, apiKey, encryptionKey);

      const providers = await listConfiguredProviders();
      setConfiguredProviders(providers);

      setApiKey('');
      setMessage(`${AI_PROVIDERS[selectedProvider].name} API key saved in encrypted storage.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save the API key.');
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

  async function handleDeleteEmptyVault() {
    if (configuredProviders.length > 0) {
      setError('Remove all provider keys before deleting the vault.');
      return;
    }

    const confirmed = window.confirm(
      'Delete this empty vault? This cannot be undone.'
    );

    if (!confirmed) return;

    try {
      await destroyVault();
      setEncryptionKey(null);
      setHasVault(false);
      setConfiguredProviders([]);
      setMessage('The empty vault has been deleted. You can create a new vault.');
      clearMessages();
    } catch {
      setError('Unable to delete the vault.');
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
            OmniVox · AI Configuration
          </p>
          <h2 className="mt-2 text-2xl font-bold text-slate-900">
            AI Provider Settings
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Connect your own AI provider accounts. OmniVox will not use an
            owner-funded default API key.
          </p>
        </div>

        <span
          className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
            isUnlocked
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-slate-100 text-slate-700'
          }`}
        >
          {isUnlocked ? 'Vault unlocked' : 'Vault locked'}
        </span>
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
            Set up your secure key vault
          </h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Create a master passphrase. It will be used to encrypt your
            provider API keys in this browser.
          </p>

          <form onSubmit={handleCreateVault} className="mt-5 space-y-4">
            <div>
              <label htmlFor="vault-passphrase" className="mb-1 block text-sm font-semibold text-slate-700">
                Master passphrase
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
                Confirm master passphrase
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
              Create Secure Vault
            </button>
          </form>
        </div>
      )}

      {hasVault && !isUnlocked && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5">
          <h3 className="text-lg font-bold text-slate-900">
            Unlock your API key vault
          </h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Enter the master passphrase you used when creating the vault.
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
              Unlock Vault
            </button>
          </form>

          {configuredProviders.length === 0 && (
            <div className="mt-4 border-t border-amber-200 pt-4">
              <p className="text-xs leading-5 text-amber-900">
                This empty vault cannot currently verify a passphrase. If you
                have not saved any keys, you can delete it and create it again.
              </p>
              <button
                type="button"
                onClick={handleDeleteEmptyVault}
                className="mt-3 text-sm font-semibold text-red-700 underline"
              >
                Delete empty vault
              </button>
            </div>
          )}
        </div>
      )}

      {isUnlocked && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
            <div>
              <p className="text-sm font-semibold text-slate-800">
                Secure vault active
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Your encryption key is held in application memory while unlocked.
              </p>
            </div>

            <button
              type="button"
              onClick={handleLock}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Lock Vault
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
              <div>
                <label htmlFor="provider-select" className="mb-1 block text-sm font-semibold text-slate-700">
                  AI provider
                </label>
                <select
                  id="provider-select"
                  value={selectedProvider}
                  onChange={(event) => setSelectedProvider(event.target.value as AIProvider)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100"
                >
                  {Object.values(AI_PROVIDERS).map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name}
                    </option>
                  ))}
                </select>
              </div>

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
                  API access may require billing and is subject to provider pricing and limits.
                  OpenAI API usage is billed separately from a ChatGPT subscription.
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Supports: {AI_PROVIDERS[selectedProvider].capabilities.join(' · ')}
                </p>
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
                className="rounded-xl bg-cyan-700 px-5 py-3 text-sm font-semibold text-white hover:bg-cyan-800"
              >
                Save Encrypted API Key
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

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <h3 className="text-sm font-bold text-amber-900">
          Important security information
        </h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-amber-900">
          <li>API keys are encrypted using AES-GCM before browser storage.</li>
          <li>Your master passphrase is not stored by this component.</li>
          <li>Forgetting the passphrase means the saved keys cannot be recovered.</li>
          <li>Clearing browser site data may permanently erase the saved vault.</li>
          <li>When provider processing is implemented, the selected key must be sent to the backend over HTTPS for the provider request. The backend must not save or log it.</li>
          <li>Saving a key here does not yet connect that provider to Voice Studio.</li>
        </ul>
      </div>
    </section>
  );
}
