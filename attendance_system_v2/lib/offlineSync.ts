import { apiRequest, endpoints } from '@/lib/api';
import {
    getOfflineSessions,
    getOfflineAttendanceRecords,
    saveOfflineSessions,
    saveOfflineAttendanceRecords,
    OfflineSession,
    OfflineAttendanceRecord,
} from '@/lib/offlineBLE';

export interface SyncResult {
    success: boolean;
    syncedSessions: number;
    syncedRecords: number;
    errors: string[];
}

export async function syncOfflineData(): Promise<SyncResult> {
    const sessions = await getOfflineSessions();
    const records = await getOfflineAttendanceRecords();

    const unsyncedSessions = sessions.filter(s => !s.synced);
    const unsyncedRecords = records.filter(r => !r.synced);

    if (unsyncedSessions.length === 0 && unsyncedRecords.length === 0) {
        return {
            success: true,
            syncedSessions: 0,
            syncedRecords: 0,
            errors: []
        };
    }

    try {
        const payload = {
            sessions: unsyncedSessions,
            records: unsyncedRecords,
        };

        const response = await apiRequest<any>('/api/attendance/offline-batch-sync/', {
            method: 'POST',
            body: JSON.stringify(payload),
        });

        if (response.status === 'SUCCESS' || response.status === 'OK') {
            // Mark synced sessions
            unsyncedSessions.forEach(s => s.synced = true);
            await saveOfflineSessions(sessions);

            // Mark synced records
            unsyncedRecords.forEach(r => r.synced = true);
            await saveOfflineAttendanceRecords(records);

            return {
                success: true,
                syncedSessions: unsyncedSessions.length,
                syncedRecords: unsyncedRecords.length,
                errors: response.errors || [],
            };
        } else {
            throw new Error(response.message || 'Batch sync failed on server');
        }
    } catch (err: any) {
        console.error('[OfflineSync] Batch sync error:', err);
        return {
            success: false,
            syncedSessions: 0,
            syncedRecords: 0,
            errors: [err.message || 'Network error during synchronization'],
        };
    }
}
