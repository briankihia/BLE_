'use client';

import React, { useState, useEffect, useRef } from 'react';
import { apiRequest, endpoints } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { toast } from 'sonner';
import { BluetoothLowEnergy } from '@capgo/capacitor-bluetooth-low-energy';
import { Device } from '@capacitor/device';
import { Bluetooth, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import BiometricPrompt from './BiometricPrompt';
import PresenceTracker from '@/components/PresenceTracker';
import { useTerminology } from '@/hooks/use-terminology';

import { Capacitor } from '@capacitor/core';

export default function StudentAttendance() {
    const { token, user } = useAuth();
    const terms = useTerminology();

    const [sessionId, setSessionId] = useState<number | null>(null);
    const [verificationStatus, setVerificationStatus] = useState<'IDLE' | 'SCANNING' | 'HANDSHAKING' | 'READY_TO_VERIFY' | 'IN_PROGRESS' | 'VERIFIED' | 'FAILED'>('IDLE');
    const [biometricStatus, setBiometricStatus] = useState({
        has_face_registered: false,
        has_fingerprint_registered: false
    });
    const [message, setMessage] = useState('');
    const isScanningRef = useRef(false);
    const isLockedOnRef = useRef(false);
    const isHandshakingRef = useRef(false);
    const scanListenerRef = useRef<any>(null);

    const logToServer = (level: string, message: string) => {
        console.log(`[Student BLE] [${level}] ${message}`);
        apiRequest(endpoints.clientLog, {
            method: 'POST',
            body: JSON.stringify({ level, message })
        }).catch(() => {});
    };

    const startNativeScan = async () => {
        try {
            isLockedOnRef.current = false;
            isHandshakingRef.current = false;
            localStorage.removeItem('student_verified_session_id'); // Clear active session on fresh scan
            
            // 1. Request Permissions (Crucial for Android/iOS)
            const permissions = await BluetoothLowEnergy.requestPermissions();
            if (permissions.bluetooth !== 'granted') {
                setVerificationStatus('FAILED');
                setMessage('Bluetooth permissions are required to scan.');
                return;
            }

            // 2. Initialize the BLE module
            await BluetoothLowEnergy.initialize({ mode: 'central' });
            
            // 3. Check if Bluetooth is actually enabled
            const isEnabled = await BluetoothLowEnergy.isEnabled();
            if (!isEnabled.enabled) {
                setVerificationStatus('FAILED');
                setMessage('Please turn on your Bluetooth to continue.');
                return;
            }

            setVerificationStatus('SCANNING');
            isScanningRef.current = true;
            setMessage(terms.classroomBeaconScanning);

            // Remove existing listener if any
            if (scanListenerRef.current) {
                const listener = scanListenerRef.current;
                scanListenerRef.current = null;
                try {
                    await listener.remove();
                } catch {}
            }

            // Set up listener for scan results
            scanListenerRef.current = await BluetoothLowEnergy.addListener('deviceScanned', async (event: any) => {
                // Mutex guard: ignore packet if already locked on, handshaking, or scanning stopped
                if (!isScanningRef.current || isLockedOnRef.current || isHandshakingRef.current) return;

                const name = event.device?.name || event.device?.localName || '';
                const serviceUuids = event.device?.serviceUuids || [];
                
                // Get ONLY Attenda 128-bit UUIDs (length 36, starts with dedicated 'a77d' signature)
                const validTokens = serviceUuids.filter((uuid: string) => 
                    typeof uuid === 'string' && uuid.length === 36 && uuid.toLowerCase().startsWith('a77d')
                );
                
                if (validTokens.length > 0) {
                    // Lock immediately so no further packets can trigger concurrent handshakes
                    isLockedOnRef.current = true;
                    isScanningRef.current = false;

                    // Immediately detach listener
                    if (scanListenerRef.current) {
                        const listener = scanListenerRef.current;
                        scanListenerRef.current = null;
                        listener.remove().catch(() => {});
                    }

                    // Stop physical scanning non-blockingly
                    BluetoothLowEnergy.stopScan().catch(() => {});

                    console.log(`[Student BLE] Attenda classroom signal matched! Device: "${name || 'Attenda'}"`);
                    setVerificationStatus('HANDSHAKING');
                    setMessage('Attenda signal received! Verifying beacon...');
                    
                    // Attempt handshakes for the advertised UUIDs sequentially.
                    let success = false;
                    for (const detectedToken of validTokens) {
                        const verified = await handleHandshake(detectedToken);
                        if (verified) {
                            success = true;
                            break;
                        }
                    }
                    
                    if (!success) {
                        isLockedOnRef.current = false;
                        isHandshakingRef.current = false;
                        setVerificationStatus('FAILED');
                        setMessage(user?.tenant_type === 'ENTERPRISE' ? 'No active shift matches the scanned beacon.' : 'No active class session matches the scanned beacon.');
                    }
                }
            });

            await BluetoothLowEnergy.startScan();

            // Safety timeout
            setTimeout(async () => {
                if (isScanningRef.current && !isLockedOnRef.current) {
                    await stopNativeScan();
                    setVerificationStatus('FAILED');
                    setMessage('No class found in range. Please try again.');
                }
            }, 30000);

        } catch (error: any) {
            console.error('BLE Scan Error', error);
            const isGestureError = error.name === 'SecurityError' || error.message?.includes('gesture');
            
            if (isGestureError && Capacitor.getPlatform() === 'web') {
                setVerificationStatus('IDLE');
                setMessage('Click below to activate Bluetooth scanning.');
            } else {
                toast.error('Failed to start BLE scanner: ' + error.message);
                setVerificationStatus('FAILED');
                setMessage('Bluetooth error: ' + error.message);
            }
        }
    };

    const stopNativeScan = async () => {
        isScanningRef.current = false;
        if (scanListenerRef.current) {
            const listener = scanListenerRef.current;
            scanListenerRef.current = null;
            try {
                await listener.remove();
            } catch {}
        }
        try {
            await BluetoothLowEnergy.stopScan();
        } catch (e: any) {
            console.error('Failed to stop scan', e);
        }
    };

    const handleHandshake = async (detectedToken: string): Promise<boolean> => {
        if (isHandshakingRef.current) return false;
        isHandshakingRef.current = true;
        setVerificationStatus('HANDSHAKING');
        try {
            const deviceInfo = await Device.getId();
            const deviceId = deviceInfo.identifier;
            const normalizedToken = detectedToken.toLowerCase().trim();

            if (!normalizedToken.startsWith('a77d')) {
                console.warn('[Student BLE] Ignored non-Attenda token:', normalizedToken);
                return false;
            }

            try {
                const response = await apiRequest<any>(endpoints.attendanceHandshake, {
                    method: 'POST',
                    body: JSON.stringify({ token: normalizedToken, device_id: deviceId })
                });

                if (response.status === 'VERIFIED' || response.message?.includes('successful') || response.session_id) {
                    const targetSessionId = response.session_id;
                    setSessionId(targetSessionId);

                    // Use biometric status directly from handshake payload if available
                    if (response.has_face_registered !== undefined || response.has_fingerprint_registered !== undefined) {
                        setBiometricStatus({
                            has_face_registered: !!response.has_face_registered,
                            has_fingerprint_registered: !!response.has_fingerprint_registered
                        });
                    } else {
                        try {
                            const status = await apiRequest<any>(endpoints.biometricStatus);
                            setBiometricStatus(status);
                        } catch (e) {
                            console.warn('[Student BLE] Biometric status fetch warning:', e);
                        }
                    }

                    setVerificationStatus('READY_TO_VERIFY');
                    toast.success(user?.tenant_type === 'ENTERPRISE' ? 'Shift Beacon Detected! Please verify your identity.' : 'Class Detected! Please verify your identity.');
                    return true;
                }
            } catch (netErr: any) {
                // Differentiate real network failure (offline) vs server rejection
                const isNetworkDown = !navigator.onLine || 
                                      netErr?.message?.includes('Failed to fetch') || 
                                      netErr?.message?.includes('NetworkError') || 
                                      netErr?.message?.includes('network') ||
                                      netErr?.name === 'TypeError';

                if (isNetworkDown) {
                    console.log('[Student BLE] Operating in offline mode with verified Attenda token:', normalizedToken);
                    setSessionId(normalizedToken as any);
                    setVerificationStatus('READY_TO_VERIFY');
                    toast.success(user?.tenant_type === 'ENTERPRISE' ? 'Beacon Detected (Offline Mode)! Please verify your identity.' : 'Class Beacon Detected (Offline Mode)! Please verify your identity.');
                    return true;
                } else {
                    console.warn('[Student BLE] Server rejected token:', netErr?.message || netErr);
                    return false;
                }
            }

            return false;
        } catch (err: any) {
            console.error('Handshake failed', err);
            return false;
        } finally {
            isHandshakingRef.current = false;
        }
    };

    const handleResetToScan = async () => {
        localStorage.removeItem('student_verified_session_id');
        setSessionId(null);
        setVerificationStatus('IDLE');
        setMessage('');
        await startNativeScan();
    };

    useEffect(() => {
        const checkActiveSession = async () => {
            const storedSessionId = localStorage.getItem('student_verified_session_id');
            if (storedSessionId) {
                const parsedId = parseInt(storedSessionId);
                const isNumeric = !isNaN(parsedId) && String(parsedId) === storedSessionId.trim();

                if (isNumeric) {
                    try {
                        // Verify if the session is still active on the backend
                        await apiRequest<any>(endpoints.sessionTokens(parsedId));
                        setSessionId(parsedId);
                        setVerificationStatus('VERIFIED');
                        logToServer('INFO', `Restored verified status for active session ${parsedId}.`);
                        return;
                    } catch (error) {
                        console.log("[StudentAttendance] Online session ended or inactive. Resetting scanner.");
                        localStorage.removeItem('student_verified_session_id');
                        await startNativeScan();
                        return;
                    }
                } else {
                    // Check if student has offline record stored
                    try {
                        const { getOfflineAttendanceRecords } = await import('@/lib/offlineBLE');
                        const offlineRecs = await getOfflineAttendanceRecords(storedSessionId);
                        if (offlineRecs.length > 0) {
                            const latestRec = offlineRecs[offlineRecs.length - 1];
                            const recordTime = new Date(latestRec.timestamp).getTime();
                            const isRecent = Date.now() - recordTime < 2 * 60 * 60 * 1000; // within 2 hours
                            
                            // If record is fresh and not yet expired
                            if (isRecent) {
                                setSessionId(storedSessionId as any);
                                setVerificationStatus('VERIFIED');
                                return;
                            }
                        }
                    } catch {}
                    console.log("[StudentAttendance] Expired or stale offline session. Resetting scanner.");
                    localStorage.removeItem('student_verified_session_id');
                    await startNativeScan();
                }
            } else {
                await startNativeScan();
            }
        };

        checkActiveSession();

        return () => {
            stopNativeScan();
        };
    }, []);

    const [elapsedSeconds, setElapsedSeconds] = useState(0);

    useEffect(() => {
        const timer = setInterval(() => {
            setElapsedSeconds(prev => prev + 1);
        }, 1000);
        return () => clearInterval(timer);
    }, []);

    const formatTimer = (secs: number) => {
        const m = Math.floor(secs / 60).toString().padStart(2, '0');
        const s = (secs % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    };

    return (
        <div className="w-full max-w-md mx-auto min-h-[calc(100dvh-80px)] pb-[calc(6rem+env(safe-area-inset-bottom,0px))] flex flex-col justify-between">
            {/* Topbar */}
            <div className="flex items-center justify-between px-5 pt-6 pb-4">
                <div className="flex items-center gap-2.5">
                    <div className="w-[34px] h-[34px] rounded-[9px] bg-[#2B3163] flex items-center justify-center border border-[#34397A] shadow-sm">
                        <svg className="w-[17px] height-[17px]" viewBox="0 0 24 24" fill="none" stroke="#8C97FF" strokeWidth="2" strokeLinecap="round">
                            <path d="M6.5 6.5l11 11L12 22V2l5.5 5.5-11 11"/>
                        </svg>
                    </div>
                    <div>
                        <div className="font-display font-semibold text-[16px] tracking-tight text-[#F2F3EF]">Attenda</div>
                        <div className="font-mono text-[9.5px] text-[#4B505A] tracking-wider uppercase">PROXIMITY CHECK-IN</div>
                    </div>
                </div>
                <div className="text-[#4B505A] text-lg tracking-widest cursor-pointer select-none">⋯</div>
            </div>

            {/* Status Strip */}
            <div className="mx-5 mb-4 flex items-center justify-between bg-[#131519] border border-[#1C1F25] rounded-[10px] px-3.5 py-2.5 shadow-sm">
                <div className="flex items-center gap-2">
                    <div className={`w-1.5 h-1.5 rounded-full ${['SCANNING', 'HANDSHAKING', 'READY_TO_VERIFY', 'VERIFIED'].includes(verificationStatus) ? 'bg-[#3ED6B8] shadow-[0_0_0_3px_#173F38]' : 'bg-[#E5484D]'}`} />
                    <span className="font-mono text-[11px] text-[#8A8F99] tracking-wide">
                        Status <b className="text-[#F2F3EF] font-medium lowercase">{verificationStatus}</b>
                    </span>
                </div>
                <div className="font-mono text-[11px] text-[#4B505A]">
                    {verificationStatus === 'SCANNING' ? 'OPTIMAL' : verificationStatus === 'VERIFIED' ? 'CONNECTED' : 'STANDBY'}
                </div>
            </div>

            {/* Hero Scanner / Status Container */}
            <div className="mx-5 mb-5 bg-[#131519] border border-[#1C1F25] rounded-[18px] p-6 sm:p-8 flex flex-col items-center relative flex-1 justify-center shadow-lg">
                {/* HUD Corners */}
                <div className="absolute top-3.5 left-3.5 w-4 h-4 border-t-2 border-l-2 border-[#24272E] rounded-tl-sm pointer-events-none" />
                <div className="absolute top-3.5 right-3.5 w-4 h-4 border-t-2 border-r-2 border-[#24272E] rounded-tr-sm pointer-events-none" />
                <div className="absolute bottom-3.5 left-3.5 w-4 h-4 border-b-2 border-l-2 border-[#24272E] rounded-bl-sm pointer-events-none" />
                <div className="absolute bottom-3.5 right-3.5 w-4 h-4 border-b-2 border-r-2 border-[#24272E] rounded-br-sm pointer-events-none" />

                {(verificationStatus === 'IDLE' || verificationStatus === 'SCANNING') && (
                    <div className="flex flex-col items-center text-center my-auto py-4">
                        {/* Radar Animation */}
                        <div 
                            onClick={() => startNativeScan()}
                            className="w-[150px] h-[150px] relative flex items-center justify-center mb-7 cursor-pointer group"
                            title="Click to scan for attendance signal"
                        >
                            <div className="absolute rounded-full border border-[#173F38] w-[150px] h-[150px]" />
                            <div className="absolute rounded-full border border-[#173F38] w-[110px] h-[110px]" />
                            {verificationStatus === 'SCANNING' && (
                                <>
                                    <div className="absolute rounded-full border border-[#3ED6B8] animate-radar" />
                                    <div className="absolute rounded-full border border-[#3ED6B8] animate-radar-delayed" />
                                </>
                            )}
                            <div className="w-16 h-16 rounded-full bg-[#191C22] border border-[#2C3038] group-hover:border-[#3ED6B8]/50 flex items-center justify-center z-10 shadow-md transition-all active:scale-95">
                                <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="#3ED6B8" strokeWidth="2" strokeLinecap="round">
                                    <path d="M6.5 6.5l11 11L12 22V2l5.5 5.5-11 11"/>
                                </svg>
                            </div>
                        </div>

                        <div className="font-display font-semibold text-[17px] text-[#F2F3EF] mb-2">
                            {verificationStatus === 'SCANNING' ? 'Scanning for class signal' : 'Ready to scan'}
                        </div>
                        <div className="text-[12.5px] text-[#8A8F99] text-center leading-relaxed max-w-[240px] mb-4">
                            {verificationStatus === 'SCANNING' 
                                ? "Stay inside the lecture room. Check-in confirms automatically once in range." 
                                : "Tap the radar circle to scan for the active class signal."}
                        </div>

                        {verificationStatus === 'IDLE' && (
                            <Button
                                onClick={() => startNativeScan()}
                                className="bg-[#2B3163] hover:bg-[#34397A] text-[#AEB8FF] border border-[#34397A] font-display font-medium text-xs px-4 py-2 rounded-xl"
                            >
                                Tap to Connect
                            </Button>
                        )}
                    </div>
                )}

                {verificationStatus === 'HANDSHAKING' && (
                    <div className="flex flex-col items-center text-center my-auto py-4">
                        <div className="w-16 h-16 rounded-full bg-[#191C22] border border-[#3ED6B8]/40 flex items-center justify-center mb-6 animate-pulse">
                            <Loader2 className="w-7 h-7 text-[#3ED6B8] animate-spin" />
                        </div>
                        <div className="font-display font-semibold text-[17px] text-[#3ED6B8] mb-2">Signal Detected</div>
                        <div className="text-[12.5px] text-[#8A8F99] text-center max-w-[240px] mb-6">
                            Establishing secure connection with attendance session...
                        </div>
                    </div>
                )}

                {verificationStatus === 'READY_TO_VERIFY' && (
                    <div className="w-full flex flex-col items-center text-center my-auto py-2 space-y-5">
                        <div className="w-16 h-16 rounded-full bg-[#2B3163] border border-[#34397A] flex items-center justify-center text-[#8C97FF] shadow-lg">
                            <CheckCircle className="w-8 h-8 text-[#3ED6B8]" />
                        </div>
                        <div>
                            <div className="font-display font-semibold text-[18px] text-[#F2F3EF] mb-1.5">Class Signal Verified</div>
                            <div className="text-[12.5px] text-[#8A8F99] max-w-[240px] mx-auto">
                                Session link established. Confirm your identity to finalize attendance.
                            </div>
                        </div>
                        <Button
                            onClick={() => setVerificationStatus('IN_PROGRESS')}
                            className="w-full h-12 bg-[#5B6EF5] hover:bg-[#5B6EF5]/90 text-white font-display font-semibold rounded-xl transition-all shadow-md active:scale-95"
                        >
                            Start Identity Verification
                        </Button>
                    </div>
                )}

                {(verificationStatus === 'IN_PROGRESS' && sessionId) && (
                    <div className="w-full my-auto py-2">
                        <BiometricPrompt
                            sessionId={sessionId}
                            hasFaceRegistered={biometricStatus.has_face_registered}
                            hasFingerprintRegistered={biometricStatus.has_fingerprint_registered}
                            onSuccess={() => {
                                setVerificationStatus('VERIFIED');
                                localStorage.setItem('student_verified_session_id', sessionId.toString());
                            }}
                            onCancel={() => setVerificationStatus('READY_TO_VERIFY')}
                        />
                    </div>
                )}

                {verificationStatus === 'VERIFIED' && (
                    <div className="flex flex-col items-center text-center my-auto py-4 space-y-4">
                        <div className="w-16 h-16 rounded-full bg-[#173F38] border border-[#3ED6B8] flex items-center justify-center shadow-lg">
                            <CheckCircle className="w-8 h-8 text-[#3ED6B8]" />
                        </div>
                        <div>
                            <div className="font-display font-semibold text-[19px] text-[#3ED6B8] mb-1">Check-in Confirmed</div>
                            <div className="text-[12.5px] text-[#8A8F99] max-w-[240px]">
                                Your attendance signature has been securely recorded.
                            </div>
                        </div>
                        <Button
                            onClick={handleResetToScan}
                            variant="outline"
                            className="w-full max-w-[240px] h-10 bg-[#191C22] hover:bg-[#24272E] text-[#F2F3EF] border border-[#24272E] font-medium text-xs rounded-xl shadow-sm"
                        >
                            Scan for Next Class
                        </Button>
                        {typeof sessionId === 'number' && !isNaN(sessionId) && <PresenceTracker sessionId={sessionId} />}
                    </div>
                )}

                {verificationStatus === 'FAILED' && (
                    <div className="flex flex-col items-center text-center my-auto py-4 space-y-4">
                        <div className="w-16 h-16 rounded-full bg-[#E5484D]/10 border border-[#E5484D]/30 flex items-center justify-center text-[#E5484D]">
                            <AlertCircle className="w-8 h-8" />
                        </div>
                        <div>
                            <div className="font-display font-semibold text-[17px] text-[#E5484D] mb-1">Check-in Failed</div>
                            <div className="text-[12.5px] text-[#8A8F99] max-w-[240px]">{message || 'Signal lost or verification interrupted.'}</div>
                        </div>
                        <Button
                            onClick={() => startNativeScan()}
                            className="w-full h-11 bg-[#191C22] hover:bg-[#24272E] text-[#F2F3EF] border border-[#24272E] font-medium text-sm rounded-xl"
                        >
                            Retry Scan
                        </Button>
                    </div>
                )}

                {/* HUD Footer Telemetry */}
                <div className="w-full border-t border-[#1C1F25] pt-3.5 mt-4 flex justify-between">
                    <div className="text-center flex-1">
                        <div className="font-mono text-[12.5px] text-[#F2F3EF] font-medium">{sessionId ? `SESS-${sessionId}` : 'CS-401'}</div>
                        <div className="font-mono text-[9px] text-[#4B505A] tracking-wider mt-0.5">SESSION</div>
                    </div>
                    <div className="text-center flex-1 border-x border-[#1C1F25]">
                        <div className="font-mono text-[12.5px] text-[#F2F3EF] font-medium">{formatTimer(elapsedSeconds)}</div>
                        <div className="font-mono text-[9px] text-[#4B505A] tracking-wider mt-0.5">ELAPSED</div>
                    </div>
                    <div className="text-center flex-1">
                        <div className="font-mono text-[12.5px] text-[#F2F3EF] font-medium">SECURE LINK</div>
                        <div className="font-mono text-[9px] text-[#4B505A] tracking-wider mt-0.5">PROTOCOL</div>
                    </div>
                </div>
            </div>
        </div>
    );
}




