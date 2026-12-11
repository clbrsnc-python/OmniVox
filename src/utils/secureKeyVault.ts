
import type {
  AIProvider,
  EncryptedKeyVault,
  EncryptedProviderKey,
} from '../types/aiProviders.ts';

const DB_NAME = 'omnivox_secure_vault';
const DB_VERSION = 1;
const STORE_NAME = 'vault';
const VAULT_ID = 'provider_keys_v1';

const PBKDF2_ITERATIONS = 600_000;
const AES_KEY_LENGTH = 256;

// Kept only in this page's JavaScript memory; never written to browser storage.
let activeVaultEncryptionKey: CryptoKey | null = null;

export function getActiveVaultEncryptionKey(): CryptoKey | null {
  return activeVaultEncryptionKey;
}

export function clearActiveVaultEncryptionKey(): void {
  activeVaultEncryptionKey = null;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(
      new Error('Unable to open secure API key storage.')
    );
  });
}

async function readVault(): Promise<EncryptedKeyVault | null> {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).get(VAULT_ID);

    request.onsuccess = () => {
      db.close();
      resolve(request.result ?? null);
    };

    request.onerror = () => {
      db.close();
      reject(new Error('Unable to read encrypted API key vault.'));
    };
  });
}

async function saveVault(vault: EncryptedKeyVault): Promise<void> {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');

    transaction.objectStore(STORE_NAME).put(vault, VAULT_ID);

    transaction.oncomplete = () => {
      db.close();
      resolve();
    };

    transaction.onerror = () => {
      db.close();
      reject(new Error('Unable to save encrypted API key vault.'));
    };

    transaction.onabort = () => {
      db.close();
      reject(new Error('Saving the encrypted vault was cancelled.'));
    };
  });
}

async function deleteVault(): Promise<void> {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');

    transaction.objectStore(STORE_NAME).delete(VAULT_ID);

    transaction.oncomplete = () => {
      db.close();
      resolve();
    };

    transaction.onerror = () => {
      db.close();
      reject(new Error('Unable to delete the encrypted vault.'));
    };
  });
}

async function deriveEncryptionKey(
  passphrase: string,
  salt: Uint8Array
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    material,
    {
      name: 'AES-GCM',
      length: AES_KEY_LENGTH,
    },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptValue(
  value: string,
  key: CryptoKey
): Promise<{ ciphertext: string; iv: string }> {
  const iv = randomBytes(12);

  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
    },
    key,
    new TextEncoder().encode(value)
  );

  return {
    ciphertext: toBase64(new Uint8Array(encrypted)),
    iv: toBase64(iv),
  };
}

async function decryptValue(
  ciphertext: string,
  iv: string,
  key: CryptoKey
): Promise<string> {
  const decrypted = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: fromBase64(iv) as BufferSource,
    },
    key,
    fromBase64(ciphertext) as BufferSource
  );

  return new TextDecoder().decode(decrypted);
}

export async function vaultExists(): Promise<boolean> {
  return (await readVault()) !== null;
}

export async function createVault(
  passphrase: string
): Promise<void> {
  if (passphrase.length < 12) {
    throw new Error(
      'Choose a master passphrase with at least 12 characters.'
    );
  }

  if (await vaultExists()) {
    throw new Error('An API key vault already exists.');
  }

  const salt = randomBytes(16);

  const key = await deriveEncryptionKey(passphrase, salt);

  const verifier = await encryptValue('OmniVox secure vault verification', key);

  const vault: EncryptedKeyVault = {
    version: 1,
    salt: toBase64(salt),
    verifier,
    entries: [],
    updatedAt: new Date().toISOString(),
  };

  await saveVault(vault);
}

export async function unlockVault(
  passphrase: string
): Promise<CryptoKey> {
  const vault = await readVault();

  if (!vault || vault.version !== 1) {
    throw new Error('Secure API key vault not found.');
  }

  const key = await deriveEncryptionKey(
    passphrase,
    fromBase64(vault.salt)
  );

  // Verify the passphrase even when no provider keys have been saved.
  if (vault.verifier) {
    const verification = await decryptValue(
      vault.verifier.ciphertext,
      vault.verifier.iv,
      key
    );
    if (verification !== 'OmniVox secure vault verification') {
      throw new Error('Incorrect master passphrase.');
    }
  } else if (vault.entries.length > 0) {
    // Backward compatibility for vaults created by the earlier prototype.
    await decryptValue(vault.entries[0].ciphertext, vault.entries[0].iv, key);
  } else {
    throw new Error('This older empty vault cannot verify its passphrase. Delete it and create a new vault.');
  }

  activeVaultEncryptionKey = key;
  return key;
}

export async function saveProviderKey(
  provider: AIProvider,
  apiKey: string,
  encryptionKey: CryptoKey
): Promise<void> {
  const cleanKey = apiKey.trim();

  if (!cleanKey) {
    throw new Error('API key cannot be empty.');
  }

  const vault = await readVault();

  if (!vault) {
    throw new Error('Create your secure vault first.');
  }

  const encrypted = await encryptValue(cleanKey, encryptionKey);

  const entry: EncryptedProviderKey = {
    provider,
    ciphertext: encrypted.ciphertext,
    iv: encrypted.iv,
    updatedAt: new Date().toISOString(),
  };

  const entries = vault.entries.filter(
    (item) => item.provider !== provider
  );

  entries.push(entry);

  await saveVault({
    ...vault,
    entries,
    updatedAt: new Date().toISOString(),
  });
}

export async function getProviderKey(
  provider: AIProvider,
  encryptionKey: CryptoKey
): Promise<string | null> {
  const vault = await readVault();

  if (!vault) {
    throw new Error('Secure vault does not exist.');
  }

  const entry = vault.entries.find(
    (item) => item.provider === provider
  );

  if (!entry) return null;

  return decryptValue(
    entry.ciphertext,
    entry.iv,
    encryptionKey
  );
}

export async function listConfiguredProviders(): Promise<AIProvider[]> {
  const vault = await readVault();

  if (!vault) return [];

  return vault.entries.map((entry) => entry.provider);
}

export async function removeProviderKey(
  provider: AIProvider
): Promise<void> {
  const vault = await readVault();

  if (!vault) return;

  await saveVault({
    ...vault,
    entries: vault.entries.filter(
      (entry) => entry.provider !== provider
    ),
    updatedAt: new Date().toISOString(),
  });
}

export async function destroyVault(): Promise<void> {
  await deleteVault();
}
