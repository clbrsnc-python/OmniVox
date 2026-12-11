import type { AIProvider } from '../types/aiProviders.ts';

// API keys are held only in page memory. The browser's own password manager
// may offer to save/autofill the credential; OmniVox does not persist it.
const sessionKeys = new Map<AIProvider, string>();

export function getActiveVaultEncryptionKey(): CryptoKey | null {
  return null;
}
export function clearActiveVaultEncryptionKey(): void {
  sessionKeys.clear();
}
export async function vaultExists(): Promise<boolean> {
  return sessionKeys.size > 0;
}
export async function createVault(): Promise<void> {
  // Kept as a compatibility no-op for older imports.
}
export async function unlockVault(): Promise<CryptoKey> {
  throw new Error('A private vault password is no longer used.');
}
export async function saveProviderKey(provider: AIProvider, apiKey: string): Promise<void> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) throw new Error('API key cannot be empty.');
  sessionKeys.set(provider, cleanKey);
}
export async function getProviderKey(provider: AIProvider): Promise<string | null> {
  return sessionKeys.get(provider) ?? null;
}
export async function listConfiguredProviders(): Promise<AIProvider[]> {
  return [...sessionKeys.keys()];
}
export async function removeProviderKey(provider: AIProvider): Promise<void> {
  sessionKeys.delete(provider);
}
export async function destroyVault(): Promise<void> {
  sessionKeys.clear();
}
