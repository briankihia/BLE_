import { getRemoteApiUrl, getCachedApiUrl } from './firebaseConfig';

interface RequestOptions extends RequestInit {
  token?: string;
}

// Prefetch remote config on client startup
if (typeof window !== 'undefined') {
  getRemoteApiUrl().catch(() => {});
}

export async function getBaseUrl(): Promise<string> {
  return await getRemoteApiUrl();
}

export function getBaseUrlSync(): string {
  return getCachedApiUrl();
}

export function getSocketUrl(endpoint: string): string {
  const baseUrl = getCachedApiUrl();
  const protocol = baseUrl.startsWith('https') ? 'wss' : 'ws';
  const host = baseUrl.replace(/^https?:\/\//, '');
  return `${protocol}://${host}${endpoint}`;
}

let refreshPromise: Promise<string | null> | null = null;

export async function refreshAccessToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const refreshToken = localStorage.getItem('auth_refresh');
  if (!refreshToken) return null;

  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const baseUrl = getBaseUrlSync();
      const res = await fetch(`${baseUrl}${endpoints.refresh}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
        },
        body: JSON.stringify({ refresh: refreshToken }),
      });

      if (!res.ok) {
        throw new Error(`Refresh failed with status ${res.status}`);
      }

      const data = await res.json();
      if (data.access) {
        localStorage.setItem('auth_token', data.access);
        if (data.refresh) {
          localStorage.setItem('auth_refresh', data.refresh);
        }
        window.dispatchEvent(new CustomEvent('auth:token-refreshed', { detail: data.access }));
        return data.access as string;
      }
      return null;
    } catch (err) {
      console.error('[API] Failed to refresh token:', err);
      localStorage.removeItem('auth_token');
      localStorage.removeItem('auth_refresh');
      window.dispatchEvent(new CustomEvent('auth:logged-out'));
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiRequest<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { token, headers, ...customConfig } = options;

  const getHeaders = (authToken?: string | null) => ({
    'Content-Type': 'application/json',
    'ngrok-skip-browser-warning': 'true',
    ...(authToken
      ? { Authorization: `Bearer ${authToken}` }
      : (typeof window !== 'undefined' && localStorage.getItem('auth_token'))
        ? { Authorization: `Bearer ${localStorage.getItem('auth_token')}` }
        : {}
    ),
    ...headers,
  });

  const config: RequestInit = {
    method: 'GET',
    headers: getHeaders(token),
    ...customConfig,
  };

  const baseUrl = getBaseUrlSync();
  const url = `${baseUrl}${endpoint}`;
  console.log(`[API] Requesting: ${url}`, config);

  try {
    let response = await fetch(url, config);
    console.log(`[API] Response Status: ${response.status}`);

    // If 401 Unauthorized and not already an auth endpoint, attempt automatic token refresh
    if (response.status === 401 && endpoint !== endpoints.login && endpoint !== endpoints.refresh && endpoint !== endpoints.register) {
      console.log(`[API] 401 detected on ${endpoint}. Attempting automatic token refresh...`);
      const newAccessToken = await refreshAccessToken();
      if (newAccessToken) {
        console.log(`[API] Token refresh succeeded. Retrying ${endpoint}...`);
        const retryConfig: RequestInit = {
          ...config,
          headers: getHeaders(newAccessToken),
        };
        response = await fetch(url, retryConfig);
        console.log(`[API] Retry Response Status: ${response.status}`);
      }
    }

    let data;
    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      data = await response.json();
      console.log('[API] Response Data:', data);
    } else {
      // If not JSON, probably an HTML error page (404/500)
      const text = await response.text();
      console.error('[API] Response Text (Non-JSON):', text);
      try {
        data = JSON.parse(text); // Try parsing anyway just in case
      } catch (e) {
        throw new Error(`API Error (${response.status}): ${text.slice(0, 100)}...`);
      }
    }

    if (!response.ok) {
      console.error('[API] Request Failed:', data);
      throw new Error(data.detail || data.message || JSON.stringify(data) || 'API Request Failed');
    }

    return data;
  } catch (error) {
    console.error('[API] Network or Parsing Error:', error);
    throw error;
  }
}

export const endpoints = {
  // Auth
  register: '/api/auth/register/',
  login: '/api/auth/login/',
  refresh: '/api/auth/refresh/',
  profile: '/api/auth/profile/',

  // Lecture
  startSession: '/api/sessions/start/',
  endSession: '/api/sessions/end/',
  scanStudent: '/api/attendance/scan/',
  verifyQR: '/api/qr/verify/',
  getStats: (sessionId: number | string) => `/api/sessions/${sessionId}/stats/`,
  sessionTokens: (sessionId: number | string) => `/api/sessions/${sessionId}/tokens/`,
  attendanceHandshake: '/api/attendance/handshake/',
  attendanceHeartbeat: '/api/attendance/heartbeat/',
  attendanceCheckout: '/api/attendance/checkout/',
  submitSignature: '/api/attendance/submit-signature/',
  exportPDF: (sessionId: number | string) => `/api/sessions/${sessionId}/export-pdf/`,

  // Student
  generateQR: '/api/qr/generate/',
  biometricChallenge: '/api/biometric/challenge/',
  biometricVerify: '/api/biometric/verify/',
  verifyBiometric: '/api/verify/biometric/',
  faceRegister: '/api/biometric/face-register/',
  faceVerify: '/api/biometric/face-verify/',
  biometricStatus: '/api/student/biometric-status/', // New status endpoint

  // Registration
  registerBiometricChallenge: '/api/biometric/register/challenge/',
  registerBiometricVerify: '/api/biometric/register/verify/',

  // History & Academic
  lecturerAssignedUnits: '/api/lecturer/assigned-units/',
  sessionRoster: (sessionId: number | string) => `/api/sessions/${sessionId}/roster/`,
  lecturerSessions: '/api/lecturer/sessions/',
  lecturerSessionDetails: (sessionId: number | string) => `/api/lecturer/sessions/${sessionId}/details/`,
  studentHistory: '/api/student/history/',
  clientLog: '/api/client-log/',
};

// WebAuthn Types
export interface PublicKeyCredentialCreationOptionsJSON {
  challenge: string;
  rp: { name: string; id: string };
  user: {
    id: string;
    name: string;
    displayName: string;
  };
  pubKeyCredParams: { type: string; alg: number }[];
  timeout?: number;
  attestation?: string;
  authenticatorSelection?: {
    authenticatorAttachment?: string;
    requireResidentKey?: boolean;
    userVerification?: string;
  };
}

