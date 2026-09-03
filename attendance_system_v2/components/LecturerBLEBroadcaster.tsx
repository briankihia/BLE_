'use client';

import React, { useState, useEffect } from 'react';
import useWebSocket, { ReadyState } from 'react-use-websocket';
import { getSocketUrl, apiRequest, endpoints } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { BluetoothLowEnergy } from '@capgo/capacitor-bluetooth-low-energy';
import { Bluetooth, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

interface LecturerBLEBroadcasterProps {
    sessionId: number;
    onClose: () => void;
}

export default function LecturerBLEBroadcaster({ sessionId, onClose }: LecturerBLEBroadcasterProps) {
    const { token } = useAuth();
    const effectiveToken = token || (typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null);
    const [qrPayload, setQrPayload] = useState<string>('');
    const [isBroadcasting, setIsBroadcasting] = useState(false);
    const [timeLeft, setTimeLeft] = useState(30);
    const [isInitialized, setIsInitialized] = useState(false);

    const socketUrl = (sessionId && effectiveToken)
        ? getSocketUrl(`/ws/lecturer/session/${sessionId}/?token=${encodeURIComponent(effectiveToken)}`)
        : null;

    const { lastMessage, readyState } = useWebSocket(socketUrl, {
        shouldReconnect: () => true,
        reconnectAttempts: 15,
        reconnectInterval: 2000,
    });

    const logToServer = async (level: string, message: string) => {
        console.log(`[Lecturer BLE] [${level}] ${message}`);
        try {
            await apiRequest(endpoints.clientLog, {
                method: 'POST',
                body: JSON.stringify({ level, message })
            });
        } catch (e) {
            console.error('Failed to send log to server:', e);
        }
    };

    // One-time BLE setup when component mounts
    const setupBLE = async (): Promise<boolean> => {
        try {
            await logToServer('INFO', 'Performing one-time BLE peripheral setup...');
            
            // Request permissions for peripheral mode
            await logToServer('INFO', 'Requesting BLE peripheral/advertising permissions...');
            const permissions = await BluetoothLowEnergy.requestPermissions();
            await logToServer('INFO', `BLE permissions result: ${JSON.stringify(permissions)}`);
            if (permissions.bluetooth !== 'granted') {
                toast.error('Bluetooth permissions are required to broadcast.');
                await logToServer('WARNING', 'Bluetooth permissions NOT granted by user.');
                return false;
            }

            await logToServer('INFO', 'Initializing BLE in peripheral mode...');
            await BluetoothLowEnergy.initialize({ mode: 'peripheral' });
            
            // Check if Bluetooth is on
            const isEnabled = await BluetoothLowEnergy.isEnabled();
            await logToServer('INFO', `BLE radio enabled status: ${isEnabled.enabled}`);
            if (!isEnabled.enabled) {
                toast.error('Please turn on Bluetooth to start broadcasting.');
                await logToServer('WARNING', 'Bluetooth is disabled on the device.');
                try {
                    if (typeof (BluetoothLowEnergy as any).openBluetoothSettings === 'function') {
                        await (BluetoothLowEnergy as any).openBluetoothSettings();
                    }
                } catch {
                    // Ignore settings navigation failure
                }
                return false;
            }

            setIsInitialized(true);
            await logToServer('INFO', 'One-time BLE peripheral setup completed successfully.');
            return true;
        } catch (e: any) {
            await logToServer('ERROR', `One-time BLE setup failed: ${e.message}`);
            return false;
        }
    };

    // Handle WebSocket Messages
    useEffect(() => {
        if (lastMessage !== null) {
            try {
                const data = JSON.parse(lastMessage.data);
                if (data.type === 'BLE_TOKEN_UPDATE') {
                    logToServer('INFO', `WebSocket received BLE Token rotation: ${data.token}`);
                    setQrPayload(data.token);
                    setTimeLeft(30);
                    broadcastToken(data.token);
                }
            } catch (e: any) {
                console.error('Failed to parse WebSocket message', e);
                logToServer('ERROR', `Failed to parse WebSocket message: ${e.message || String(e)}`);
            }
        }
    }, [lastMessage]);

    // Timer logic
    useEffect(() => {
        const timerId = setInterval(() => {
            setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(timerId);
    }, []);

    const broadcastToken = async (bleToken: string) => {
        try {
            await logToServer('INFO', `Preparing BLE advertising for token: ${bleToken}`);

            let ready = isInitialized;
            if (!ready) {
                ready = await setupBLE();
            }
            if (!ready) {
                await logToServer('WARNING', 'Cannot broadcast: BLE setup is not ready.');
                return;
            }

            await logToServer('INFO', 'Stopping previous BLE broadcast...');
            await stopBroadcast();

            await logToServer('INFO', `Triggering startAdvertising with empty name (payload size optimization)...`);
            await BluetoothLowEnergy.startAdvertising({
                name: '',
                services: [bleToken],
                includeName: false
            });

            setIsBroadcasting(true);
            await logToServer('SUCCESS', `Physical BLE advertising active for service UUID: ${bleToken}`);
        } catch (error: any) {
            console.error('Broadcast error:', error);
            setIsBroadcasting(false);
            toast.error('Failed to start BLE broadcast: ' + error.message);
            await logToServer('ERROR', `Broadcasting failed at native level: ${error.message}`);
        }
    };

    const stopBroadcast = async () => {
        try {
            await BluetoothLowEnergy.stopAdvertising();
            await logToServer('INFO', 'BLE advertising stopped.');
        } catch (error: any) {
            console.error('Failed to stop broadcast', error);
            await logToServer('WARNING', `Failed to stop advertising: ${error.message}`);
        }
    };

    useEffect(() => {
        // Trigger one-time setup on mount
        setupBLE();

        // Stop broadcast on unmount
        return () => {
            stopBroadcast();
            setIsBroadcasting(false);
        };
    }, []);

    const connectionStatus = {
        [ReadyState.CONNECTING]: 'Connecting',
        [ReadyState.OPEN]: 'Connected',
        [ReadyState.CLOSING]: 'Closing',
        [ReadyState.CLOSED]: 'Closed',
        [ReadyState.UNINSTANTIATED]: 'Uninstantiated',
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
                        <p className="text-[#5B6EF5] font-mono font-bold animate-pulse text-base tracking-wider">ZONE BROADCASTING</p>
                    ) : (
                        <p className="text-zinc-500 font-mono font-bold text-base tracking-wider">STANDBY</p>
                    )}
                    <p className="text-[#8A8F99] text-xs">Session Signal Active — Attendees in range will automatically connect</p>
                </div>

                {/* Connection Status & Timer pill */}
                <div className="flex items-center justify-between text-xs text-[#8A8F99] font-mono bg-[#131519] border border-[#1C1F25] px-4 py-2 rounded-full w-full">
                    <div className="flex items-center gap-2">
                        <div className={`w-2 h-2 rounded-full ${readyState === ReadyState.OPEN ? 'bg-[#3ED6B8] shadow-[0_0_0_2px_#173F38]' : 'bg-[#E5484D]'}`} />
                        <span className="capitalize">{connectionStatus}</span>
                    </div>
                    <div>
                        <span>Sync in: {timeLeft}s</span>
                    </div>
                </div>
            </div>
        </div>
    );
}
