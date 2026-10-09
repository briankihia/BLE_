'use client';

import React, { useState, useEffect, useRef } from 'react';
import useWebSocket, { ReadyState } from 'react-use-websocket';
import { getSocketUrl, apiRequest, endpoints } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { BluetoothLowEnergy } from '@capgo/capacitor-bluetooth-low-energy';
import { generateRollingTOTPToken, getOfflineAttendanceRecords, OfflineAttendanceRecord } from '@/lib/offlineBLE';
import { Bluetooth, X, Users, WifiOff, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

interface LecturerBLEBroadcasterProps {
    sessionId: number | string;
    sessionSeed?: string;
    isOffline?: boolean;
    onClose: () => void;
}

export default function LecturerBLEBroadcaster({
    sessionId,
    sessionSeed,
    isOffline = false,
    onClose,
}: LecturerBLEBroadcasterProps) {
    const { token } = useAuth();
    const effectiveToken = token || (typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null);
    const [qrPayload, setQrPayload] = useState<string>('');
    const [isBroadcasting, setIsBroadcasting] = useState(false);
    const [timeLeft, setTimeLeft] = useState(30);
    const [isInitialized, setIsInitialized] = useState(false);
    const [offlineRecords, setOfflineRecords] = useState<OfflineAttendanceRecord[]>([]);

    const [isUnauthorized, setIsUnauthorized] = useState(false);

    const isNumericSession = typeof sessionId === 'number' || (!isNaN(Number(sessionId)) && !String(sessionId).startsWith('OFFLINE_'));
    const numericSessionId = isNumericSession ? Number(sessionId) : null;

    const socketUrl = (!isOffline && numericSessionId && effectiveToken && !isUnauthorized)
        ? getSocketUrl(`/ws/lecturer/session/${numericSessionId}/?token=${encodeURIComponent(effectiveToken)}`)
        : null;

    const { lastMessage, readyState } = useWebSocket(socketUrl, {
        shouldReconnect: (closeEvent) => {
            if (isOffline || isUnauthorized) return false;
            // Never retry on explicit auth/permission rejection codes (4403, 1008, 4003)
            if (closeEvent.code === 4403 || closeEvent.code === 1008 || closeEvent.code === 4003) {
                return false;
            }
            return true;
        },
        reconnectAttempts: 3,
        reconnectInterval: 4000,
        onError: (event) => {
            console.warn('[Lecturer BLE WS] Connection error:', event);
        },
        onClose: (event) => {
            console.log(`[Lecturer BLE WS] Connection closed (code: ${event.code})`);
            if (event.code === 4403 || event.code === 1008 || event.code === 4003) {
                setIsUnauthorized(true);
                toast.error('Session is not active or you do not have permission for this session.');
            }
        },
    });

    const isOfflineActive = isOffline || isUnauthorized || readyState === ReadyState.CLOSED || !socketUrl;

    const logToServer = (level: string, message: string) => {
        console.log(`[Lecturer BLE] [${level}] ${message}`);
        if (!isOfflineActive) {
            apiRequest(endpoints.clientLog, {
                method: 'POST',
                body: JSON.stringify({ level, message })
            }).catch(() => {});
        }
    };

    // One-time BLE setup when component mounts
    const setupBLE = async (): Promise<boolean> => {
        try {
            await logToServer('INFO', 'Performing one-time BLE peripheral setup...');
            
            const permissions = await BluetoothLowEnergy.requestPermissions();
            if (permissions.bluetooth !== 'granted') {
                toast.error('Bluetooth permissions are required to broadcast.');
                return false;
            }

            await BluetoothLowEnergy.initialize({ mode: 'peripheral' });
            
            const isEnabled = await BluetoothLowEnergy.isEnabled();
            if (!isEnabled.enabled) {
                toast.error('Please turn on Bluetooth to start broadcasting.');
                return false;
            }

            setIsInitialized(true);
            return true;
        } catch (e: any) {
            console.error('[Lecturer BLE] One-time BLE setup failed:', e);
            return false;
        }
    };

    const broadcastToken = async (bleToken: string) => {
        try {
            let ready = isInitialized;
            if (!ready) {
                ready = await setupBLE();
            }
            if (!ready) return;

            await stopBroadcast();

            await BluetoothLowEnergy.startAdvertising({
                name: '',
                services: [bleToken],
                includeName: false
            });

            setIsBroadcasting(true);
            setQrPayload(bleToken);
            console.log(`[Lecturer BLE] Active physical BLE advertising: ${bleToken}`);
        } catch (error: any) {
            console.error('Broadcast error:', error);
            setIsBroadcasting(false);
            toast.error('Failed to start BLE broadcast: ' + error.message);
        }
    };

    const stopBroadcast = async () => {
        try {
            await BluetoothLowEnergy.stopAdvertising();
        } catch (error: any) {
            console.error('Failed to stop broadcast', error);
        }
    };

    // WebSocket Online Token Rotation
    useEffect(() => {
        if (!isOfflineActive && lastMessage !== null) {
            try {
                const data = JSON.parse(lastMessage.data);
                if (data.type === 'BLE_TOKEN_UPDATE') {
                    setQrPayload(data.token);
                    setTimeLeft(30);
                    broadcastToken(data.token);
                }
            } catch (e: any) {
                console.error('Failed to parse WebSocket message', e);
            }
        }
    }, [lastMessage, isOfflineActive]);

    // Offline Local TOTP Generation Loop
    useEffect(() => {
        if (!isOfflineActive) return;

        const effectiveSeed = sessionSeed || String(sessionId);
        
        const rotateLocalToken = async () => {
            const token = await generateRollingTOTPToken(effectiveSeed, 30);
            setTimeLeft(30);
            await broadcastToken(token);
        };

        rotateLocalToken();
        const interval = setInterval(rotateLocalToken, 30000);

        return () => clearInterval(interval);
    }, [isOfflineActive, sessionSeed, sessionId]);

    // Timer countdown
    useEffect(() => {
        const timerId = setInterval(() => {
            setTimeLeft((prev) => (prev > 0 ? prev - 1 : 30));
        }, 1000);
        return () => clearInterval(timerId);
    }, []);

    // Refresh offline attendance records count
    useEffect(() => {
        const refreshOfflineList = async () => {
            const recs = await getOfflineAttendanceRecords(String(sessionId));
            setOfflineRecords(recs);
        };
        refreshOfflineList();
        const interval = setInterval(refreshOfflineList, 4000);
        return () => clearInterval(interval);
    }, [sessionId]);

    useEffect(() => {
        setupBLE();
        return () => {
            stopBroadcast();
            setIsBroadcasting(false);
        };
    }, []);

    const connectionStatus = isOfflineActive
        ? 'Offline BLE Mode (TOTP Mesh)'
        : {
            [ReadyState.CONNECTING]: 'Connecting Cloud WS',
            [ReadyState.OPEN]: 'Connected (Live WS)',
            [ReadyState.CLOSING]: 'Closing',
            [ReadyState.CLOSED]: 'Offline Mesh Active',
            [ReadyState.UNINSTANTIATED]: 'Offline Standby',
        }[readyState];

    return (
        <div className="flex flex-col items-center justify-center h-full w-full p-4 bg-zinc-950 text-white relative">
            {/* Dismiss Button */}
            <div className="absolute top-2 right-2 z-50">
                <Button variant="ghost" className="text-white hover:bg-white/20 rounded-full h-10 w-10 p-0" onClick={onClose}>
                    <X size={20} />
                </Button>
            </div>

            <div className="flex flex-col items-center justify-center space-y-4 max-w-xs w-full">
                {/* Bluetooth Icon with Ping Animation */}
                <div className="relative flex items-center justify-center">
                    <Bluetooth size={64} className={`transition-all duration-700 ${isBroadcasting ? 'text-blue-500 scale-110' : 'text-zinc-600 scale-100'}`} />
                    {isBroadcasting && (
                        <div className="absolute inset-0 animate-ping opacity-75 rounded-full border-4 border-blue-500 w-16 h-16 m-auto"></div>
                    )}
                </div>

                <div className="text-center space-y-1">
                    {isBroadcasting ? (
                        <p className="text-[#5B6EF5] font-mono font-bold animate-pulse text-base tracking-wider">
                            {isOfflineActive ? 'OFFLINE ZONE BROADCASTING' : 'ZONE BROADCASTING'}
                        </p>
                    ) : (
                        <p className="text-zinc-500 font-mono font-bold text-base tracking-wider">STANDBY</p>
                    )}
                    <p className="text-[#8A8F99] text-xs">
                        {isOfflineActive
                            ? 'Local TOTP Signal Active — Nearby attendees can check in with zero internet'
                            : 'Session Signal Active — Attendees in range will automatically connect'}
                    </p>
                </div>

                {/* Offline Checked-in Attendees Counter */}
                {offlineRecords.length > 0 && (
                    <div className="flex items-center gap-2 bg-[#173F38]/50 border border-[#3ED6B8]/40 px-3 py-1.5 rounded-xl text-xs font-mono text-[#3ED6B8]">
                        <Users size={14} />
                        <span>{offlineRecords.length} Offline Check-ins Recorded</span>
                    </div>
                )}

                {/* Connection Status & Timer pill */}
                <div className="flex items-center justify-between text-xs text-[#8A8F99] font-mono bg-[#131519] border border-[#1C1F25] px-4 py-2 rounded-full w-full">
                    <div className="flex items-center gap-2 truncate max-w-[170px]">
                        <div className={`w-2 h-2 rounded-full shrink-0 ${isBroadcasting ? 'bg-[#3ED6B8] shadow-[0_0_0_2px_#173F38]' : 'bg-[#E5484D]'}`} />
                        <span className="truncate">{connectionStatus}</span>
                    </div>
                    <div>
                        <span>Rotate: {timeLeft}s</span>
                    </div>
                </div>
            </div>
        </div>
    );
}
