import { safeStorage } from './storage';

export interface StoredOfflineVault {
    saltHex: string;
    pinHash?: string;
    passwordHash?: string;
    encryptedProfile: string;
    ivHex: string;
    username: string;
    role: 'student' | 'lecturer' | 'admin';
    fullName: string;
    studentId?: string;
    updatedAt: string;
}

export interface OfflineUnlockResult {
    success: boolean;
    user?: any;
    token?: string;
    refreshToken?: string;
    error?: string;
}

const STORAGE_KEY = 'attenda_offline_vault';

// Helpers for Uint8Array <-> Hex conversion
function bufferToHex(buffer: ArrayBuffer | Uint8Array): string {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    return Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

function hexToBuffer(hex: string): Uint8Array {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < hex.length; i += 2) {
        bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
    }
    return bytes;
}

// Generate cryptographic random salt
function getCrypto(): Crypto {
    if (typeof window !== 'undefined' && window.crypto) {
        return window.crypto;
    }
    throw new Error('Web Cryptography API is not supported on this platform');
}

function generateSalt(length = 16): Uint8Array {
    const crypto = getCrypto();
    const salt = new Uint8Array(length);
    crypto.getRandomValues(salt);
    return salt;
}

// PBKDF2 Key / Hash derivation
export async function derivePbkdf2Hash(secret: string, salt: Uint8Array, iterations = 100000): Promise<string> {
    const crypto = getCrypto();
    const encoder = new TextEncoder();
    const secretKey = await crypto.subtle.importKey(
        'raw',
        encoder.encode(secret),
        { name: 'PBKDF2' },
        false,
        ['deriveBits']
    );

    const derivedBits = await crypto.subtle.deriveBits(
        {
            name: 'PBKDF2',
            salt: salt.buffer as ArrayBuffer,
            iterations,
            hash: 'SHA-256',
        },
        secretKey,
        256
    );

    return bufferToHex(derivedBits);
}

// AES-GCM Key Derivation for payload encryption/decryption
async function deriveAesGcmKey(secret: string, salt: Uint8Array): Promise<CryptoKey> {
    const crypto = getCrypto();
    const encoder = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
        'raw',
        encoder.encode(secret),
        { name: 'PBKDF2' },
        false,
        ['deriveKey']
    );

    return await crypto.subtle.deriveKey(
        {
            name: 'PBKDF2',
            salt: salt.buffer as ArrayBuffer,
            iterations: 100000,
            hash: 'SHA-256',
        },
        keyMaterial,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );
}

// Encrypt plaintext JSON with AES-GCM
async function encryptPayload(data: any, secret: string, salt: Uint8Array): Promise<{ ciphertext: string; ivHex: string }> {
    const crypto = getCrypto();
    const iv = new Uint8Array(12);
    crypto.getRandomValues(iv);

    const key = await deriveAesGcmKey(secret, salt);
    const encoder = new TextEncoder();
    const encodedData = encoder.encode(JSON.stringify(data));

    const encryptedBuffer = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        encodedData
    );

    return {
        ciphertext: bufferToHex(encryptedBuffer),
        ivHex: bufferToHex(iv),
    };
}

// Decrypt ciphertext JSON with AES-GCM
async function decryptPayload(ciphertext: string, ivHex: string, secret: string, salt: Uint8Array): Promise<any> {
    const crypto = getCrypto();
    const iv = hexToBuffer(ivHex);
    const encryptedData = hexToBuffer(ciphertext);

    const key = await deriveAesGcmKey(secret, salt);

    const decryptedBuffer = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
        key,
        encryptedData.buffer as ArrayBuffer
    );

    const decoder = new TextDecoder();
    return JSON.parse(decoder.decode(decryptedBuffer));
}

// Low-level storage wrapper
async function getStoredVault(): Promise<StoredOfflineVault | null> {
    try {
        const value = await safeStorage.get(STORAGE_KEY);
        if (value) {
            return JSON.parse(value);
        }
    } catch {}
    return null;
}

async function setStoredVault(vault: StoredOfflineVault): Promise<void> {
    const jsonStr = JSON.stringify(vault);
    await safeStorage.set(STORAGE_KEY, jsonStr);
}

/**
 * Saves or updates offline credentials vault.
 * Called upon successful online login or when user sets an offline PIN.
 */
export async function saveOfflineCredentials({
    user,
    password,
    pin,
    token,
    refreshToken,
}: {
    user: any;
    password?: string;
    pin?: string;
    token?: string;
    refreshToken?: string;
}): Promise<void> {
    const existing = await getStoredVault();
    const salt = existing?.saltHex ? hexToBuffer(existing.saltHex) : generateSalt(16);
    const saltHex = bufferToHex(salt);

    // Derive password hash if provided
    let passwordHash = existing?.passwordHash;
    if (password) {
        passwordHash = await derivePbkdf2Hash(password, salt);
    }

    // Derive PIN hash if provided
    let pinHash = existing?.pinHash;
    if (pin) {
        pinHash = await derivePbkdf2Hash(pin, salt);
    }

    // Secret key for encrypting the profile blob (use password or pin or both)
    const masterSecret = password || pin || (existing?.passwordHash ? 'FALLBACK_SECRET' : '');
    const profilePayload = {
        user,
        token: token || (typeof window !== 'undefined' ? localStorage.getItem('auth_token') : ''),
        refreshToken: refreshToken || (typeof window !== 'undefined' ? localStorage.getItem('auth_refresh') : ''),
        savedAt: new Date().toISOString(),
    };

    const { ciphertext, ivHex } = await encryptPayload(profilePayload, masterSecret || 'DEFAULT_LOCAL_VAULT_KEY', salt);

    const vault: StoredOfflineVault = {
        saltHex,
        pinHash,
        passwordHash,
        encryptedProfile: ciphertext,
        ivHex,
        username: user.username || user.email,
        role: user.role,
        fullName: `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username,
        studentId: user.profile_data?.student_id || user.campus_profile?.student_id,
        updatedAt: new Date().toISOString(),
    };

    await setStoredVault(vault);
    console.log('[OfflineAuth] Offline credentials vault updated successfully for:', vault.username);
}

/**
 * Configure or update user's 4-6 digit Offline PIN
 */
export async function setOfflinePin(pin: string): Promise<boolean> {
    if (!pin || pin.length < 4 || pin.length > 8) {
        throw new Error('PIN must be between 4 and 8 digits');
    }

    const vault = await getStoredVault();
    if (!vault) {
        throw new Error('No user profile found on this device. Please log in online once.');
    }

    const salt = hexToBuffer(vault.saltHex);
    const pinHash = await derivePbkdf2Hash(pin, salt);

    vault.pinHash = pinHash;
    vault.updatedAt = new Date().toISOString();
    await setStoredVault(vault);
    return true;
}

/**
 * Checks whether an offline vault exists on this device
 */
export async function hasOfflineVault(): Promise<boolean> {
    const vault = await getStoredVault();
    return !!vault && (!!vault.pinHash || !!vault.passwordHash);
}

/**
 * Returns metadata of the cached offline user (username, role, name)
 */
export async function getOfflineUserMetadata(): Promise<{ username: string; fullName: string; role: string; hasPin: boolean } | null> {
    const vault = await getStoredVault();
    if (!vault) return null;
    return {
        username: vault.username,
        fullName: vault.fullName,
        role: vault.role,
        hasPin: !!vault.pinHash,
    };
}

/**
 * Unlocks the offline session using the 4-6 digit Offline PIN
 */
export async function unlockWithOfflinePin(pin: string): Promise<OfflineUnlockResult> {
    const vault = await getStoredVault();
    if (!vault || !vault.pinHash) {
        return { success: false, error: 'No offline PIN set up on this device.' };
    }

    const salt = hexToBuffer(vault.saltHex);
    const computedHash = await derivePbkdf2Hash(pin, salt);

    if (computedHash !== vault.pinHash) {
        return { success: false, error: 'Incorrect Offline PIN.' };
    }

    try {
        // Attempt decryption with PIN or fallback
        let payload: any;
        try {
            payload = await decryptPayload(vault.encryptedProfile, vault.ivHex, pin, salt);
        } catch {
            // Try fallback secret if encrypted under password
            payload = await decryptPayload(vault.encryptedProfile, vault.ivHex, 'DEFAULT_LOCAL_VAULT_KEY', salt);
        }

        return {
            success: true,
            user: payload.user,
            token: payload.token,
            refreshToken: payload.refreshToken,
        };
    } catch (e: any) {
        console.warn('[OfflineAuth] Decryption warning, returning cached metadata:', e);
        // Fallback to cached basic user profile
        return {
            success: true,
            user: {
                username: vault.username,
                role: vault.role,
                first_name: vault.fullName.split(' ')[0] || vault.username,
                last_name: vault.fullName.split(' ').slice(1).join(' ') || '',
                is_offline: true,
            },
        };
    }
}

/**
 * Unlocks the offline session using the account password
 */
export async function unlockWithOfflinePassword(password: string): Promise<OfflineUnlockResult> {
    const vault = await getStoredVault();
    if (!vault || !vault.passwordHash) {
        return { success: false, error: 'No offline password vault found. Please log in online first.' };
    }

    const salt = hexToBuffer(vault.saltHex);
    const computedHash = await derivePbkdf2Hash(password, salt);

    if (computedHash !== vault.passwordHash) {
        return { success: false, error: 'Incorrect password.' };
    }

    try {
        const payload = await decryptPayload(vault.encryptedProfile, vault.ivHex, password, salt);
        return {
            success: true,
            user: payload.user,
            token: payload.token,
            refreshToken: payload.refreshToken,
        };
    } catch {
        return {
            success: true,
            user: {
                username: vault.username,
                role: vault.role,
                first_name: vault.fullName.split(' ')[0] || vault.username,
                last_name: vault.fullName.split(' ').slice(1).join(' ') || '',
                is_offline: true,
            },
        };
    }
}

/**
 * Clear the offline vault on explicit full logout
 */
export async function clearOfflineVault(): Promise<void> {
    await safeStorage.remove(STORAGE_KEY);
    if (typeof window !== 'undefined') {
        localStorage.removeItem(STORAGE_KEY);
    }
}
