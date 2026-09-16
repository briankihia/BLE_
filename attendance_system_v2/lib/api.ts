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

export async function apiRequest<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { token, headers, ...customConfig } = options;

  const config: RequestInit = {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'ngrok-skip-browser-warning': 'true',
      ...(token
        ? { Authorization: `Bearer ${token}` }
        : (typeof window !== 'undefined' && localStorage.getItem('auth_token'))
          ? { Authorization: `Bearer ${localStorage.getItem('auth_token')}` }
          : {}
      ),
      ...headers,
    },
    ...customConfig,
  };

  const baseUrl = await getBaseUrl();
  const url = `${baseUrl}${endpoint}`;
  console.log(`[API] Requesting: ${url}`, config);

  try {
    const response = await fetch(url, config);
    console.log(`[API] Response Status: ${response.status}`);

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
  getStats: (sessionId: number) => `/api/sessions/${sessionId}/stats/`,
  sessionTokens: (sessionId: number) => `/api/sessions/${sessionId}/tokens/`,
  attendanceHandshake: '/api/attendance/handshake/',
  attendanceHeartbeat: '/api/attendance/heartbeat/',
  attendanceCheckout: '/api/attendance/checkout/',
  submitSignature: '/api/attendance/submit-signature/',
  exportPDF: (sessionId: number) => `/api/sessions/${sessionId}/export-pdf/`,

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
  sessionRoster: (sessionId: number) => `/api/sessions/${sessionId}/roster/`,
  lecturerSessions: '/api/lecturer/sessions/',
  lecturerSessionDetails: (sessionId: number) => `/api/lecturer/sessions/${sessionId}/details/`,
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

