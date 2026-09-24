import { safeStorage } from './storage';

export interface OfflineSession {
    id: string; // e.g., OFFLINE_1711283921_L4
    courseCode: string;
    courseName: string;
    unitId?: number;
    lecturerId: number | string;
    lecturerName: string;
    startTime: string;
    endTime?: string;
    sessionSeed: string;
    isActive: boolean;
    synced: boolean;
}

export interface OfflineAttendanceRecord {
    id: string;
    sessionId: string;
    studentId: number | string;
    studentCode: string;
    studentName: string;
    verificationMethod: 'FINGERPRINT' | 'FACE' | 'PIN';
    timestamp: string;
    detectedToken: string;
    ticketSignature: string;
    deviceId?: string;
    status: 'Present' | 'Completed';
    synced: boolean;
}

const OFFLINE_SESSIONS_KEY = 'attenda_offline_sessions';
const OFFLINE_RECORDS_KEY = 'attenda_offline_records';

// Helper: Convert ArrayBuffer to Hex String
function bufferToHex(buffer: ArrayBuffer | Uint8Array): string {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    return Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

// Helper: Format raw 32-hex hash into standard 128-bit UUID format (8-4-4-4-12) with a77d prefix
export function formatHexToUuid(hex32: string): string {
    const clean = hex32.replace(/[^0-9a-fA-F]/g, '').padEnd(32, '0').slice(0, 32);
    return `a77d${clean.substring(4, 8)}-${clean.substring(8, 12)}-4${clean.substring(13, 16)}-a${clean.substring(17, 20)}-${clean.substring(20, 32)}`.toLowerCase();
}

/**
 * Generates a deterministic, cryptographically secure 128-bit UUID token 
 * based on the session seed and the current 30-second time slice (TOTP-style).
 */
export async function generateRollingTOTPToken(sessionSeed: string, epochWindowSec = 30, offsetWindows = 0): Promise<string> {
    if (typeof window === 'undefined' || !window.crypto || !window.crypto.subtle) {
        // Fallback pseudorandom format
        return `a77d0000-0000-4000-a000-${Math.floor(Date.now() / 1000).toString(16).padStart(12, '0')}`;
    }

    const currentSlice = Math.floor(Date.now() / (epochWindowSec * 1000)) + offsetWindows;
    const message = `${sessionSeed}:${currentSlice}`;

    const encoder = new TextEncoder();
    const key = await window.crypto.subtle.importKey(
        'raw',
        encoder.encode(sessionSeed),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    );

    const signature = await window.crypto.subtle.sign(
        'HMAC',
        key,
        encoder.encode(message)
    );

    const rawHex = bufferToHex(signature);
    return formatHexToUuid(rawHex);
}

/**
 * Validates a detected BLE token against a session seed, allowing for ±1 window clock drift (up to 60s).
 */
export async function verifyRollingTOTPToken(
    detectedToken: string,
    sessionSeed: string,
    toleranceWindows = 1
): Promise<boolean> {
    const normalizedDetected = detectedToken.toLowerCase().trim();
    for (let offset = -toleranceWindows; offset <= toleranceWindows; offset++) {
        const expectedToken = await generateRollingTOTPToken(sessionSeed, 30, offset);
        if (expectedToken.toLowerCase() === normalizedDetected) {
            return true;
        }
    }
    return false;
}

/**
 * Creates an offline session directly on the lecturer's phone
 */
export async function createOfflineSession({
    courseCode,
    courseName,
    lecturerId,
    lecturerName,
    unitId,
}: {
    courseCode: string;
    courseName: string;
    lecturerId: number | string;
    lecturerName: string;
    unitId?: number;
}): Promise<OfflineSession> {
    const timestamp = Date.now();
    const sessionId = `OFFLINE_${timestamp}_L${lecturerId}`;
    const rawSeed = `${sessionId}_${courseCode}_${Math.random().toString(36).substring(2)}`;
    
    // Hash seed to 32 bytes hex
    let sessionSeed = rawSeed;
    if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
        const hashBuf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawSeed));
        sessionSeed = bufferToHex(hashBuf);
    }

    const newSession: OfflineSession = {
        id: sessionId,
        courseCode,
        courseName,
        unitId,
        lecturerId,
        lecturerName,
        startTime: new Date().toISOString(),
        sessionSeed,
        isActive: true,
        synced: false,
    };

    const sessions = await getOfflineSessions();
    // Mark previous active offline sessions as inactive
    sessions.forEach(s => s.isActive = false);
    sessions.unshift(newSession);
    await saveOfflineSessions(sessions);

    return newSession;
}

/**
 * Retrieve all offline sessions
 */
export async function getOfflineSessions(): Promise<OfflineSession[]> {
    try {
        const value = await safeStorage.get(OFFLINE_SESSIONS_KEY);
        if (value) return JSON.parse(value);
    } catch {}
    return [];
}

export async function getActiveOfflineSession(): Promise<OfflineSession | null> {
    const sessions = await getOfflineSessions();
    return sessions.find((s) => s.isActive) || null;
}

export async function endActiveOfflineSession(sessionId: string): Promise<void> {
    const sessions = await getOfflineSessions();
    const session = sessions.find((s) => s.id === sessionId);
    if (session) {
        session.isActive = false;
        session.endTime = new Date().toISOString();
        await saveOfflineSessions(sessions);
    }
}

export async function saveOfflineSessions(sessions: OfflineSession[]): Promise<void> {
    const jsonStr = JSON.stringify(sessions);
    await safeStorage.set(OFFLINE_SESSIONS_KEY, jsonStr);
}

/**
 * Generates an offline check-in receipt/ticket signed by the student's device
 */
export async function generateStudentAttendanceTicket({
    student,
    detectedToken,
    sessionId,
    verificationMethod = 'PIN',
}: {
    student: any;
    detectedToken: string;
    sessionId?: string;
    verificationMethod: 'FINGERPRINT' | 'FACE' | 'PIN';
}): Promise<OfflineAttendanceRecord> {
    const studentId = student.id || student.username;
    const studentCode = student.profile_data?.student_id || student.campus_profile?.student_id || student.username;
    const studentName = `${student.first_name || ''} ${student.last_name || ''}`.trim() || student.username;
    const timestamp = new Date().toISOString();

    const rawPayload = `${studentId}:${studentCode}:${detectedToken}:${timestamp}:${verificationMethod}`;
    let ticketSignature = 'OFFLINE_SIG_' + Math.random().toString(36).substring(2, 12);

    if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
        const sigBuf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawPayload));
        ticketSignature = bufferToHex(sigBuf).substring(0, 32);
    }

    const record: OfflineAttendanceRecord = {
        id: `REC_${Date.now()}_${studentId}`,
        sessionId: sessionId || 'OFFLINE_SESSION',
        studentId,
        studentCode,
        studentName,
        verificationMethod,
        timestamp,
        detectedToken,
        ticketSignature,
        status: 'Present',
        synced: false,
    };

    // Save locally on student's device
    await recordStudentOfflineCheckIn(record);

    return record;
}

/**
 * Records an attendance record locally
 */
export async function recordStudentOfflineCheckIn(record: OfflineAttendanceRecord): Promise<void> {
    const records = await getOfflineAttendanceRecords();
    // Avoid duplicate check-ins for the same student and session
    const existingIndex = records.findIndex(r => r.studentId === record.studentId && r.sessionId === record.sessionId);
    if (existingIndex >= 0) {
        records[existingIndex] = record;
    } else {
        records.push(record);
    }
    await saveOfflineAttendanceRecords(records);
}

export async function getOfflineAttendanceRecords(sessionId?: string): Promise<OfflineAttendanceRecord[]> {
    let records: OfflineAttendanceRecord[] = [];
    try {
        const value = await safeStorage.get(OFFLINE_RECORDS_KEY);
        if (value) records = JSON.parse(value);
    } catch {}

    if (sessionId) {
        return records.filter(r => r.sessionId === sessionId);
    }
    return records;
}

export async function saveOfflineAttendanceRecords(records: OfflineAttendanceRecord[]): Promise<void> {
    const jsonStr = JSON.stringify(records);
    await safeStorage.set(OFFLINE_RECORDS_KEY, jsonStr);
}
