import type { AIProvider } from '../types/aiProviders.ts';
// Keys live only in page memory. The browser password manager may save/autofill them.
const keys = new Map<AIProvider,string>();
export function getActiveVaultEncryptionKey(): CryptoKey | null { return null; }
export function clearActiveVaultEncryptionKey(): void { keys.clear(); }
export async function vaultExists(): Promise<boolean> { return keys.size>0; }
export async function createVault(_passphrase?:string): Promise<void> {}
export async function unlockVault(_passphrase?:string): Promise<CryptoKey> { throw new Error('OmniVox no longer uses a private vault password.'); }
export async function saveProviderKey(provider:AIProvider,apiKey:string,_encryptionKey?:CryptoKey):Promise<void>{const clean=apiKey.trim();if(!clean)throw new Error('API key cannot be empty.');keys.set(provider,clean);}
export async function getProviderKey(provider:AIProvider,_encryptionKey?:CryptoKey):Promise<string|null>{return keys.get(provider)??null;}
export async function listConfiguredProviders():Promise<AIProvider[]>{return [...keys.keys()];}
export async function removeProviderKey(provider:AIProvider):Promise<void>{keys.delete(provider);}
export async function destroyVault():Promise<void>{keys.clear();}
