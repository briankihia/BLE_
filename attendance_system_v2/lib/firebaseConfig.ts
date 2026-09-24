import { initializeApp, getApps, getApp } from 'firebase/app';
import { getRemoteConfig, fetchAndActivate, getString } from 'firebase/remote-config';

const DEFAULT_API_URL = 'http://localhost:8000';
const STORAGE_KEY = 'remote_api_base_url';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'AIzaSyBZJFC6xOD3xH3qIwnJu2fg_DpMI8NA1HI',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || 'attendance-5d2e6.firebaseapp.com',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'attendance-5d2e6',
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || 'attendance-5d2e6.firebasestorage.app',
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '34055772735',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '1:34055772735:web:8b4e3aba0fd2d3f3f8768a',
};

let app: any = null;
try {
  if (firebaseConfig.apiKey && firebaseConfig.projectId) {
    app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
  }
} catch (e) {
  console.warn('[Firebase] Initialization error:', e);
}

let memoryCachedUrl: string | null = null;

/**
 * Returns the currently known Base API URL synchronously.
 * Reads from env variable, memory cache, localStorage, or default URL.
 */
export function getCachedApiUrl(): string {
  const isNative = typeof window !== 'undefined' && typeof (window as any).Capacitor !== 'undefined' && (window as any).Capacitor.isNativePlatform && (window as any).Capacitor.isNativePlatform();

  if (!isNative && typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    return process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL;
  }

  if (process.env.NEXT_PUBLIC_API_URL && !isNative) {
    memoryCachedUrl = process.env.NEXT_PUBLIC_API_URL;
    return process.env.NEXT_PUBLIC_API_URL;
  }

  if (memoryCachedUrl) return memoryCachedUrl;
  
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && saved.startsWith('http')) {
      memoryCachedUrl = saved;
      return saved;
    }
  }

  memoryCachedUrl = DEFAULT_API_URL;
  return DEFAULT_API_URL;
}

let isFetchingRemote = false;

/**
 * Refreshes the API URL from Firebase Remote Config in the background without blocking execution.
 */
export async function refreshRemoteApiUrlInBackground(): Promise<string | null> {
  const isNative = typeof window !== 'undefined' && typeof (window as any).Capacitor !== 'undefined' && (window as any).Capacitor.isNativePlatform && (window as any).Capacitor.isNativePlatform();

  if (!isNative && typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    return process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL;
  }

  if (typeof window === 'undefined' || !app || isFetchingRemote) {
    return null;
  }

  isFetchingRemote = true;
  try {
    const remoteConfig = getRemoteConfig(app);
    remoteConfig.settings.minimumFetchIntervalMillis = 3600000; // 1 hour cache
    
    remoteConfig.defaultConfig = {
      api_base_url: getCachedApiUrl(),
    };

    await fetchAndActivate(remoteConfig);
    const remoteUrl = getString(remoteConfig, 'api_base_url');

    if (remoteUrl && remoteUrl.startsWith('http')) {
      memoryCachedUrl = remoteUrl;
      localStorage.setItem(STORAGE_KEY, remoteUrl);
      return remoteUrl;
    }
  } catch (error) {
    console.warn('[Firebase RemoteConfig] Background fetch warning:', error);
  } finally {
    isFetchingRemote = false;
  }
  return null;
}

/**
 * Returns the active API base URL instantly from memory or local cache,
 * and triggers a non-blocking background refresh.
 */
export async function getRemoteApiUrl(): Promise<string> {
  const cachedUrl = getCachedApiUrl();
  // Fire-and-forget background refresh without delaying the API request
  refreshRemoteApiUrlInBackground().catch(() => {});
  return cachedUrl;
}

