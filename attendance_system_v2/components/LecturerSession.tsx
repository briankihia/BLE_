'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest, endpoints } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { toast } from 'sonner';
import LecturerBLEBroadcaster from '@/components/LecturerBLEBroadcaster';
import StatsDashboard from '@/components/StatsDashboard';
import { Power } from 'lucide-react';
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

export default function LecturerSession() {
    const terms = useTerminology();
    const [sessionId, setSessionId] = useState<number | null>(null);
    const [courseCode, setCourseCode] = useState('');
    const [venue, setVenue] = useState('');
    const [loading, setLoading] = useState(false);
    const [isScannerOpen, setIsScannerOpen] = useState(true);

    useEffect(() => {
        const storedId = localStorage.getItem('active_session_id');
        const storedCourse = localStorage.getItem('active_session_course');
        const storedVenue = localStorage.getItem('active_session_venue');

        if (storedId && storedCourse && storedVenue) {
            setSessionId(parseInt(storedId));
            setCourseCode(storedCourse);
            setVenue(storedVenue);
            console.log(`[LecturerSession] Restored active session ${storedId} for course ${storedCourse}`);
        }
    }, []);

    const startSession = async () => {
        if (!courseCode) {
            toast.error('Please enter a ' + terms.course.toLowerCase() + ' code');
            return;
        }
        if (!venue) {
            toast.error('Please enter a ' + terms.location.toLowerCase());
            return;
        }

        setLoading(true);

        const createSessionWithCoords = async (lat: number | null, lon: number | null) => {
            try {
                const payload = {
                    course_code: courseCode,
                    venue: venue,
                    latitude: lat,
                    longitude: lon,
                };

                const response = await apiRequest<{ id: number; message?: string }>(endpoints.startSession, {
                    method: 'POST',
                    body: JSON.stringify(payload),
                });

                setSessionId(response.id);
                localStorage.setItem('active_session_id', response.id.toString());
                localStorage.setItem('active_session_course', courseCode);
                localStorage.setItem('active_session_venue', venue);
                toast.success('Session started successfully!');
            } catch (error: any) {
                toast.error(error.message || 'Failed to start session');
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
            await apiRequest(endpoints.endSession, {
                method: 'POST',
                body: JSON.stringify({ session_id: sessionId }),
            });
            toast.success('Session ended.');
            setSessionId(null);
            setCourseCode('');
            setVenue('');
            localStorage.removeItem('active_session_id');
            localStorage.removeItem('active_session_course');
            localStorage.removeItem('active_session_venue');
        } catch (error: any) {
            toast.error('Failed to end session: ' + error.message);
        } finally {
            setLoading(false);
        }
    };

    const [manualOpen, setManualOpen] = useState(false);
    const [manualStudentId, setManualStudentId] = useState('');
    const [manualLoading, setManualLoading] = useState(false);

    const handleManualVerify = async () => {
        if (!manualStudentId) return;
        setManualLoading(true);

        try {
            // Get location if possible, else send without (backend might require it depends on session)
            // For manual entry, maybe we skip strict location or try to get it
            let lat, lon;
            try {
                if ('geolocation' in navigator) {
                    const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
                        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 5000 });
                    });
                    lat = pos.coords.latitude;
                    lon = pos.coords.longitude;
                }
            } catch (e) {
                console.warn('Location failed for manual entry, proceeding without');
            }

            const payload = {
                student_id: manualStudentId,
                session_id: sessionId,
                lecturer_latitude: lat,
                lecturer_longitude: lon,
            };

            const response = await apiRequest<{ status: string; student: string; message: string }>(endpoints.scanStudent, {
                method: 'POST',
                body: JSON.stringify(payload),
            });

            if (navigator.vibrate) navigator.vibrate(200);

            toast.success(`${response.student}: ${response.message || 'Verified manually'}`);
            setManualStudentId('');
            setManualOpen(false);

        } catch (error: any) {
            toast.error(error.message || 'Manual verification failed');
        } finally {
            setManualLoading(false);
        }
    };

    if (sessionId) {
        return (
            <div className="flex flex-col md:h-screen md:max-h-screen min-h-screen bg-background overflow-y-auto md:overflow-hidden pb-20 md:pb-0">
                {/* Header / Controls */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-3 gap-3 border-b bg-card z-10 w-full">
                    <div className="font-semibold px-2 text-sm sm:text-base md:text-lg">
                        {terms.classLabel}: <span className="text-primary font-bold">{courseCode}</span> ({venue}) <span className="text-muted-foreground text-xs sm:text-sm">#{sessionId}</span>
                    </div>
                    <div className="flex flex-wrap gap-2 w-full sm:w-auto justify-between sm:justify-end px-2">
                        <Dialog open={manualOpen} onOpenChange={setManualOpen}>
                            <DialogTrigger asChild>
                                <Button variant="outline" size="sm" className="flex-1 sm:flex-initial text-xs h-9">
                                    {terms.manualEntryBtn}
                                </Button>
                            </DialogTrigger>
                            <DialogContent className="max-w-[90vw] sm:max-w-md">
                                <DialogHeader>
                                    <DialogTitle>{terms.manualEntryTitle}</DialogTitle>
                                    <DialogDescription>
                                        {terms.manualEntryDescription}
                                    </DialogDescription>
                                </DialogHeader>
                                <div className="py-4">
                                    <Input
                                        placeholder={terms.manualEntryPlaceholder}
                                        value={manualStudentId}
                                        onChange={(e) => setManualStudentId(e.target.value)}
                                        onKeyDown={(e) => e.key === 'Enter' && handleManualVerify()}
                                        className="text-base h-11"
                                    />
                                </div>
                                <DialogFooter>
                                    <Button onClick={handleManualVerify} disabled={manualLoading} className="w-full sm:w-auto">
                                        {manualLoading ? 'Verifying...' : terms.verifyStudentBtn}
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>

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

                {/* Bottom Half: Stats */}
                <div className="flex-none md:flex-1 min-h-[400px] md:min-h-0 border-t">
                    <StatsDashboard sessionId={sessionId} />
                </div>
            </div>
        );
    }

    return (
        <div className="flex items-center justify-center min-h-[75vh] px-5 py-6 text-[#F2F3EF]">
            <div className="w-full max-w-md bg-[#131519] border border-[#1C1F25] rounded-[18px] p-6 shadow-xl space-y-6">
                <div className="text-center space-y-1">
                    <div className="font-display font-semibold text-xl text-[#F2F3EF]">{terms.startAttendanceSession}</div>
                    <div className="font-mono text-[10.5px] text-[#4B505A] tracking-wider uppercase">BROADCAST BEACON SESSION</div>
                </div>

                <div className="space-y-4">
                    <div className="space-y-3">
                        <Input
                            placeholder={terms.courseCodePlaceholder}
                            value={courseCode}
                            onChange={(e) => setCourseCode(e.target.value)}
                            className="bg-[#191C22] border-[#24272E] text-[#F2F3EF] placeholder:text-[#4B505A] rounded-xl h-12 text-sm focus:border-[#5B6EF5] font-display"
                        />
                        <Input
                            placeholder={terms.venuePlaceholder}
                            value={venue}
                            onChange={(e) => setVenue(e.target.value)}
                            className="bg-[#191C22] border-[#24272E] text-[#F2F3EF] placeholder:text-[#4B505A] rounded-xl h-12 text-sm focus:border-[#5B6EF5] font-display"
                        />
                    </div>
                    
                    <button
                        onClick={startSession}
                        disabled={loading}
                        className="w-full h-12 bg-[#5B6EF5] hover:bg-[#5B6EF5]/90 text-white font-display font-semibold rounded-xl text-sm transition-all shadow-md active:scale-95 disabled:opacity-50"
                    >
                        {loading ? 'Starting Broadcast...' : terms.startSessionBtn}
                    </button>
                    
                    <p className="text-[11px] text-center font-mono text-[#4B505A]">
                        {terms.locationAccessRequired}
                    </p>
                </div>
            </div>
        </div>
    );
}
