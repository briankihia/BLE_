'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest, endpoints } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { toast } from 'sonner';
import LecturerBLEBroadcaster from '@/components/LecturerBLEBroadcaster';
import StatsDashboard from '@/components/StatsDashboard';
import { useAuth } from '@/context/AuthContext';
import { Power, CheckCircle2, Search, UserCheck, WifiOff } from 'lucide-react';
import { useTerminology } from '@/hooks/use-terminology';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
    DialogFooter,
} from "@/components/ui/dialog"

interface AssignedUnit {
    id: number;
    code: string;
    name: string;
    description?: string;
}

interface RosterStudent {
    id: number;
    student_id: string;
    username: string;
    first_name: string;
    last_name: string;
    full_name: string;
    status: string;
    is_present: boolean;
}

export default function LecturerSession() {
    const { user } = useAuth();
    const terms = useTerminology();
    const [sessionId, setSessionId] = useState<number | string | null>(null);
    const [sessionSeed, setSessionSeed] = useState<string | undefined>(undefined);
    const [courseCode, setCourseCode] = useState('');
    const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);
    const [venue, setVenue] = useState('');
    const [loading, setLoading] = useState(false);
    const [isScannerOpen, setIsScannerOpen] = useState(true);

    // Dynamic Assigned Units
    const [assignedUnits, setAssignedUnits] = useState<AssignedUnit[]>([]);
    const [loadingUnits, setLoadingUnits] = useState(true);

    // Roster & Manual Verification
    const [manualOpen, setManualOpen] = useState(false);
    const [manualStudentId, setManualStudentId] = useState('');
    const [manualLoading, setManualLoading] = useState(false);
    const [roster, setRoster] = useState<RosterStudent[]>([]);
    const [rosterSearch, setRosterSearch] = useState('');
    const [loadingRoster, setLoadingRoster] = useState(false);

    const [isSyncing, setIsSyncing] = useState(false);

    // Reconcile session ID when offline session is synced to cloud
    useEffect(() => {
        const handleReconciled = (e: any) => {
            const { oldId, newId } = e.detail || {};
            if (oldId === sessionId || String(sessionId).startsWith('OFFLINE_')) {
                setSessionId(newId);
                setSessionSeed(undefined);
                toast.success('Offline session reconciled with cloud records!');
            }
        };
        window.addEventListener('session_reconciled', handleReconciled);
        return () => window.removeEventListener('session_reconciled', handleReconciled);
    }, [sessionId]);

    const handleSyncCloud = async () => {
        setIsSyncing(true);
        try {
            const { syncOfflineData } = await import('@/lib/offlineSync');
            const res = await syncOfflineData();
            if (res.success) {
                toast.success(`Synced ${res.syncedSessions} session(s) and ${res.syncedRecords} records!`);
                if (sessionId && res.sessionMapping && res.sessionMapping[String(sessionId)]) {
                    const newId = res.sessionMapping[String(sessionId)];
                    setSessionId(newId);
                    setSessionSeed(undefined);
                }
            } else {
                toast.error('Sync failed: ' + (res.errors?.[0] || 'Check network connection.'));
            }
        } catch (err: any) {
            toast.error('Sync failed: ' + (err.message || 'Network error'));
        } finally {
            setIsSyncing(false);
        }
    };

    // Fetch assigned units for lecturer on mount
    useEffect(() => {
        const fetchAssignedUnits = async () => {
            try {
                const data = await apiRequest<AssignedUnit[]>(endpoints.lecturerAssignedUnits);
                setAssignedUnits(data || []);
                if (data && data.length > 0 && !courseCode) {
                    setSelectedUnitId(data[0].id);
                    setCourseCode(data[0].code);
                }
            } catch (err) {
                console.warn("Assigned units unavailable (offline mode):", err);
            } finally {
                setLoadingUnits(false);
            }
        };

        fetchAssignedUnits();

        const storedId = localStorage.getItem('active_session_id');
        const storedSeed = localStorage.getItem('active_session_seed');
        const storedCourse = localStorage.getItem('active_session_course');
        const storedVenue = localStorage.getItem('active_session_venue');

        if (storedId && storedCourse && storedVenue) {
            setSessionId(storedId.startsWith('OFFLINE_') ? storedId : parseInt(storedId));
            if (storedSeed) setSessionSeed(storedSeed);
            setCourseCode(storedCourse);
            setVenue(storedVenue);
            console.log(`[LecturerSession] Restored active session ${storedId} for course ${storedCourse}`);
        }
    }, []);

    // Fetch roster whenever manual dialog opens or session changes
    useEffect(() => {
        if (sessionId && manualOpen) {
            fetchRoster();
        }
    }, [sessionId, manualOpen]);

    const fetchRoster = async () => {
        if (!sessionId) return;
        setLoadingRoster(true);
        try {
            const data = await apiRequest<RosterStudent[]>(endpoints.sessionRoster(sessionId));
            setRoster(data || []);
        } catch (err) {
            console.error("Failed to fetch session roster:", err);
        } finally {
            setLoadingRoster(false);
        }
    };

    const startSession = async () => {
        if (!courseCode) {
            toast.error('Please select a ' + terms.sessionCode.toLowerCase() + ' / unit');
            return;
        }
        if (!venue.trim()) {
            toast.error('Please enter a ' + terms.location.toLowerCase());
            return;
        }

        setLoading(true);

        const createSessionWithCoords = async (lat: number | null, lon: number | null) => {
            try {
                const payload: any = {
                    course_code: courseCode,
                    venue: venue.trim(),
                    latitude: lat,
                    longitude: lon,
                };
                if (selectedUnitId) {
                    payload.unit_id = selectedUnitId;
                }

                const response = await apiRequest<{ id: number; message?: string }>(endpoints.startSession, {
                    method: 'POST',
                    body: JSON.stringify(payload),
                });

                setSessionId(response.id);
                setSessionSeed(undefined);
                localStorage.setItem('active_session_id', response.id.toString());
                localStorage.removeItem('active_session_seed');
                localStorage.setItem('active_session_course', courseCode);
                localStorage.setItem('active_session_venue', venue.trim());
                toast.success('Session started successfully!');
            } catch (error: any) {
                console.warn('[LecturerSession] Online session start failed, falling back to offline session creation:', error);
                try {
                    const { createOfflineSession } = await import('@/lib/offlineBLE');
                    const lecturerId = user?.id || user?.username || 'LECTURER_1';
                    const lecturerName = `${user?.first_name || ''} ${user?.last_name || ''}`.trim() || user?.username || 'Lecturer';
                    const unitName = assignedUnits.find(u => u.id === selectedUnitId)?.name || courseCode;

                    const offlineSess = await createOfflineSession({
                        courseCode,
                        courseName: unitName,
                        lecturerId,
                        lecturerName,
                        unitId: selectedUnitId || undefined
                    });

                    setSessionId(offlineSess.id);
                    setSessionSeed(offlineSess.sessionSeed);
                    localStorage.setItem('active_session_id', offlineSess.id);
                    localStorage.setItem('active_session_seed', offlineSess.sessionSeed);
                    localStorage.setItem('active_session_course', courseCode);
                    localStorage.setItem('active_session_venue', venue.trim());
                    toast.success('Offline Attendance Zone Activated! Broadcaster running.');
                } catch (offlineErr: any) {
                    console.error('Failed to create offline session:', offlineErr);
                    toast.error('Failed to start session: ' + (offlineErr.message || error.message));
                }
            } finally {
                setLoading(false);
            }
        };

        if ('geolocation' in navigator) {
            navigator.geolocation.getCurrentPosition(
                async (position) => {
                    const lat = parseFloat(position.coords.latitude.toFixed(6));
                    const lon = parseFloat(position.coords.longitude.toFixed(6));
                    await createSessionWithCoords(lat, lon);
                },
                async (error) => {
                    console.warn('Geolocation failed', error);
                    toast.warning('GPS failed or timed out. Starting session without location fencing...');
                    await createSessionWithCoords(null, null);
                },
                { enableHighAccuracy: false, timeout: 5000, maximumAge: 10000 }
            );
        } else {
            console.warn('Geolocation not supported');
            toast.warning('Geolocation not supported. Starting session without location fencing...');
            await createSessionWithCoords(null, null);
        }
    };

    const endSession = async () => {
        if (!sessionId) return;

        if (!confirm('Are you sure you want to end this session?')) return;

        setLoading(true);
        try {
            const isOfflineSession = String(sessionId).startsWith('OFFLINE_');
            if (isOfflineSession) {
                const { endActiveOfflineSession } = await import('@/lib/offlineBLE');
                await endActiveOfflineSession(String(sessionId));
                try {
                    const { syncOfflineData } = await import('@/lib/offlineSync');
                    await syncOfflineData();
                } catch (syncErr) {
                    console.warn('Auto-sync on endSession warning:', syncErr);
                }
                toast.success('Offline session ended and saved.');
            } else {
                await apiRequest(endpoints.endSession, {
                    method: 'POST',
                    body: JSON.stringify({ session_id: sessionId }),
                });
                toast.success('Session ended.');
            }
            setSessionId(null);
            setSessionSeed(undefined);
            setCourseCode('');
            setSelectedUnitId(null);
            setVenue('');
            localStorage.removeItem('active_session_id');
            localStorage.removeItem('active_session_seed');
            localStorage.removeItem('active_session_course');
            localStorage.removeItem('active_session_venue');
        } catch (error: any) {
            toast.error('Failed to end session: ' + error.message);
        } finally {
            setLoading(false);
        }
    };

    const handleManualVerify = async (targetStudentId?: string) => {
        const studentToVerify = targetStudentId || manualStudentId;
        if (!studentToVerify) {
            toast.error('Please select or enter a student registration ID');
            return;
        }
        setManualLoading(true);

        try {
            let lat, lon;
            try {
                if ('geolocation' in navigator) {
                    const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
                        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 3000 });
                    });
                    lat = pos.coords.latitude;
                    lon = pos.coords.longitude;
                }
            } catch (e) {
                console.warn('Location failed for manual entry');
            }

            const payload = {
                student_id: studentToVerify,
                session_id: sessionId,
                lecturer_latitude: lat,
                lecturer_longitude: lon,
                manual: true,
            };

            const response = await apiRequest<{ status: string; student: { name: string; registration_number: string }; message: string }>(endpoints.scanStudent, {
                method: 'POST',
                body: JSON.stringify(payload),
            });

            if (navigator.vibrate) navigator.vibrate(200);

            const name = response.student?.name || studentToVerify;
            toast.success(`${name}: Marked Present`);
            setManualStudentId('');
            // Refresh roster in modal
            fetchRoster();

        } catch (error: any) {
            toast.error(error.message || 'Manual verification failed');
        } finally {
            setManualLoading(false);
        }
    };

    const filteredRoster = roster.filter(s => {
        const term = rosterSearch.toLowerCase();
        return (
            s.student_id.toLowerCase().includes(term) ||
            s.username.toLowerCase().includes(term) ||
            s.full_name.toLowerCase().includes(term)
        );
    });

    if (sessionId) {
        return (
            <div className="flex flex-col md:h-screen md:max-h-screen min-h-screen bg-background overflow-y-auto md:overflow-hidden pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-0">
                {/* Header / Controls */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-3 gap-3 border-b bg-card z-10 w-full">
                    <div className="font-semibold px-2 text-sm sm:text-base md:text-lg">
                        {terms.classLabel}: <span className="text-primary font-bold">{courseCode}</span> ({venue}) <span className="text-muted-foreground text-xs sm:text-sm">#{sessionId}</span>
                    </div>
                    <div className="flex flex-wrap gap-2 w-full sm:w-auto justify-between sm:justify-end px-2">
                        {/* MANUAL ENTRY DIALOG (UNIT ROSTER DROPDOWN) */}
                        <Dialog open={manualOpen} onOpenChange={setManualOpen}>
                            <DialogTrigger asChild>
                                <Button variant="outline" size="sm" className="flex-1 sm:flex-initial text-xs h-9">
                                    <UserCheck className="w-3.5 h-3.5 mr-1" />
                                    {terms.manualEntryBtn}
                                </Button>
                            </DialogTrigger>
                            <DialogContent className="max-w-[95vw] sm:max-w-lg max-h-[85vh] flex flex-col p-5">
                                <DialogHeader>
                                    <DialogTitle className="text-base sm:text-lg">Manual Attendance Entry</DialogTitle>
                                    <DialogDescription className="text-xs text-muted-foreground">
                                        Select an enrolled student taking <strong>{courseCode}</strong> to mark them present instantly.
                                    </DialogDescription>
                                </DialogHeader>

                                {/* Search & Quick Select */}
                                <div className="space-y-3 py-2 flex-1 overflow-hidden flex flex-col">
                                    <div className="relative">
                                        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                                        <Input
                                            placeholder="Search by student name or reg number..."
                                            value={rosterSearch}
                                            onChange={(e) => setRosterSearch(e.target.value)}
                                            className="pl-9 h-10 text-sm"
                                        />
                                    </div>

                                    <div className="text-xs font-mono text-muted-foreground uppercase flex justify-between">
                                        <span>ENROLLED CLASS ROSTER ({filteredRoster.length})</span>
                                        <span>STATUS</span>
                                    </div>

                                    {/* Student Roster List */}
                                    <div className="overflow-y-auto max-h-[260px] space-y-1.5 pr-1">
                                        {loadingRoster ? (
                                            <div className="text-center py-6 text-xs text-muted-foreground">Loading unit roster...</div>
                                        ) : filteredRoster.length === 0 ? (
                                            <div className="text-center py-6 text-xs text-muted-foreground">
                                                No enrolled students found. You can enter an ID manually below.
                                            </div>
                                        ) : (
                                            filteredRoster.map(s => (
                                                <div
                                                    key={s.id}
                                                    className="flex items-center justify-between p-2.5 rounded-lg border bg-card/60 hover:bg-muted/40 transition-all text-xs sm:text-sm"
                                                >
                                                    <div className="flex flex-col">
                                                        <span className="font-semibold">{s.full_name}</span>
                                                        <span className="text-xs font-mono text-muted-foreground">{s.student_id}</span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        {s.status === 'Verified' ? (
                                                            <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                                                                <CheckCircle2 className="w-3.5 h-3.5" /> Present
                                                            </span>
                                                        ) : (
                                                            <Button
                                                                size="sm"
                                                                variant="secondary"
                                                                className="h-8 text-xs bg-primary/10 hover:bg-primary/20 text-primary"
                                                                disabled={manualLoading}
                                                                onClick={() => handleManualVerify(s.student_id)}
                                                            >
                                                                Verify / Mark
                                                            </Button>
                                                        )}
                                                    </div>
                                                </div>
                                            ))
                                        )}
                                    </div>

                                    {/* Manual ID Write-in fallback */}
                                    <div className="pt-2 border-t mt-2">
                                        <div className="text-xs text-muted-foreground mb-1.5">Or enter custom Student ID / Reg No:</div>
                                        <div className="flex gap-2">
                                            <Input
                                                placeholder="e.g. STU-1002"
                                                value={manualStudentId}
                                                onChange={(e) => setManualStudentId(e.target.value)}
                                                onKeyDown={(e) => e.key === 'Enter' && handleManualVerify()}
                                                className="text-sm h-9"
                                            />
                                            <Button
                                                size="sm"
                                                onClick={() => handleManualVerify()}
                                                disabled={manualLoading || !manualStudentId}
                                                className="h-9 px-4 text-xs font-medium"
                                            >
                                                {manualLoading ? 'Verifying...' : 'Mark Present'}
                                            </Button>
                                        </div>
                                    </div>
                                </div>

                                <DialogFooter className="sm:justify-end pt-2">
                                    <Button variant="outline" size="sm" onClick={() => setManualOpen(false)}>
                                        Done
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>

                        {String(sessionId).startsWith('OFFLINE_') && (
                            <Button
                                variant="outline"
                                size="sm"
                                className="flex-1 sm:flex-initial text-xs h-9 bg-primary/10 hover:bg-primary/20 text-primary border-primary/30"
                                onClick={handleSyncCloud}
                                disabled={isSyncing}
                            >
                                {isSyncing ? 'Syncing...' : 'Sync to Cloud'}
                            </Button>
                        )}
                        <Button variant="outline" size="sm" className="flex-1 sm:flex-initial text-xs h-9" onClick={() => setIsScannerOpen(true)}>
                            {terms.broadcastTokenBtn}
                        </Button>
                        <Button variant="destructive" size="sm" className="flex-1 sm:flex-initial text-xs h-9" onClick={endSession} disabled={loading}>
                            <Power className="w-3.5 h-3.5 mr-1" />
                            {terms.endSessionBtn}
                        </Button>
                    </div>
                </div>

                {/* Top Half: Scanner */}
                <div className="flex-none md:flex-1 h-[45vh] md:h-auto min-h-[300px] md:min-h-0 bg-black relative">
                    {isScannerOpen ? (
                        <LecturerBLEBroadcaster
                            sessionId={sessionId}
                            sessionSeed={sessionSeed}
                            isOffline={String(sessionId).startsWith('OFFLINE_')}
                            onClose={() => setIsScannerOpen(false)}
                        />
                    ) : (
                        <div className="flex flex-col items-center justify-center p-8 h-full space-y-4">
                            <p className="text-muted-foreground text-sm">Broadcast is closed</p>
                            <Button onClick={() => setIsScannerOpen(true)}>
                                Re-open Broadcast
                            </Button>
                        </div>
                    )}
                </div>

                {/* Bottom Half: Stats with Absentee Tracking / Offline Panel */}
                <div className="flex-none md:flex-1 min-h-[400px] md:min-h-0 border-t">
                    {String(sessionId).startsWith('OFFLINE_') ? (
                        <div className="p-8 flex flex-col items-center justify-center text-center space-y-4 h-full bg-[#131519]">
                            <div className="w-14 h-14 rounded-2xl bg-[#173F38] text-[#3ED6B8] flex items-center justify-center border border-[#3ED6B8]/30 shadow-lg animate-pulse">
                                <CheckCircle2 size={28} />
                            </div>
                            <div className="space-y-1">
                                <h3 className="font-display font-semibold text-lg text-[#F2F3EF]">Offline Attendance Beacon Active</h3>
                                <p className="text-xs text-[#8A8F99] max-w-sm leading-relaxed">
                                    Your phone is transmitting secure TOTP attendance beacons. Students can check in with zero internet. Once online, sync below to reconcile records and view registered attendees.
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                                <Button
                                    onClick={handleSyncCloud}
                                    disabled={isSyncing}
                                    className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold px-5 h-9 shadow-md"
                                >
                                    {isSyncing ? 'Reconciling with Cloud...' : 'Sync & View Registered Students'}
                                </Button>
                                <Button
                                    variant="outline"
                                    onClick={endSession}
                                    disabled={loading}
                                    className="text-xs border-destructive/40 text-destructive hover:bg-destructive/10 h-9"
                                >
                                    End Session
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <StatsDashboard sessionId={typeof sessionId === 'number' ? sessionId : parseInt(String(sessionId))} />
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className="flex items-center justify-center min-h-[75vh] px-5 py-6 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] text-[#F2F3EF]">
            <div className="w-full max-w-md bg-[#131519] border border-[#1C1F25] rounded-[18px] p-6 shadow-xl space-y-6">
                <div className="text-center space-y-1">
                    <div className="font-display font-semibold text-xl text-[#F2F3EF]">{terms.startAttendanceSession}</div>
                    <div className="font-mono text-[10.5px] text-[#4B505A] tracking-wider uppercase">ACTIVATE ATTENDANCE ZONE</div>
                </div>

                <div className="space-y-4">
                    <div className="space-y-3">
                        {/* Dynamic Assigned Units Dropdown */}
                        <div>
                            <label className="block text-xs font-mono text-[#8C9096] mb-1.5">ASSIGNED UNIT / SUBJECT</label>
                            {loadingUnits ? (
                                <div className="text-xs text-zinc-500 py-2">Loading assigned units...</div>
                            ) : assignedUnits.length > 0 ? (
                                <select
                                    value={selectedUnitId || ''}
                                    onChange={(e) => {
                                        const uid = Number(e.target.value);
                                        setSelectedUnitId(uid);
                                        const found = assignedUnits.find(u => u.id === uid);
                                        if (found) setCourseCode(found.code);
                                    }}
                                    className="w-full bg-[#191C22] border border-[#24272E] text-[#F2F3EF] rounded-xl h-12 px-3 text-sm focus:border-[#5B6EF5] font-display outline-none"
                                >
                                    {assignedUnits.map(u => (
                                        <option key={u.id} value={u.id} className="bg-[#191C22] text-[#F2F3EF]">
                                            {u.code} — {u.name}
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <Input
                                    placeholder={terms.courseCodePlaceholder}
                                    value={courseCode}
                                    onChange={(e) => setCourseCode(e.target.value)}
                                    className="bg-[#191C22] border-[#24272E] text-[#F2F3EF] placeholder:text-[#4B505A] rounded-xl h-12 text-sm focus:border-[#5B6EF5] font-display"
                                />
                            )}
                        </div>

                        {/* Location / Venue Manual Text Input */}
                        <div>
                            <label className="block text-xs font-mono text-[#8C9096] mb-1.5">LOCATION / ROOM (MANUAL ENTRY)</label>
                            <Input
                                placeholder={terms.venuePlaceholder || "e.g. Hall 4 / Lab 2"}
                                value={venue}
                                onChange={(e) => setVenue(e.target.value)}
                                className="bg-[#191C22] border-[#24272E] text-[#F2F3EF] placeholder:text-[#4B505A] rounded-xl h-12 text-sm focus:border-[#5B6EF5] font-display"
                            />
                        </div>
                    </div>
                    
                    <button
                        onClick={startSession}
                        disabled={loading || !courseCode || !venue.trim()}
                        className="w-full h-12 bg-[#5B6EF5] hover:bg-[#5B6EF5]/90 text-white font-display font-semibold rounded-xl text-sm transition-all shadow-md active:scale-95 disabled:opacity-50"
                    >
                        {loading ? 'Activating Zone...' : terms.startSessionBtn}
                    </button>
                    
                    <p className="text-[11px] text-center font-mono text-[#4B505A]">
                        {terms.locationAccessRequired}
                    </p>
                </div>
            </div>
        </div>
    );
}

