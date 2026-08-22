'use client';

import React, { useEffect, useRef } from 'react';
import { BluetoothLowEnergy } from '@capgo/capacitor-bluetooth-low-energy';
import { LocalNotifications } from '@capacitor/local-notifications';
import { apiRequest, endpoints } from '@/lib/api';

export default function PresenceTracker({ sessionId }: { sessionId: number }) {
    const failuresRef = useRef(0);
    const intervalRef = useRef<any>(null);
    const scanListenerRef = useRef<any>(null);
    const lastSuccessfulPingRef = useRef<string>(new Date().toISOString());

    useEffect(() => {
        let isActive = true;

        const startTracking = async () => {
            try {
                // Setup local notifications permissions
                const perm = await LocalNotifications.requestPermissions();
                if (perm.display === 'granted') {
                    // Notify user tracking started
                    await LocalNotifications.schedule({
                        notifications: [
                            {
                                title: "Secure-Sense",
                                body: "Attendance Active. Your presence is being verified.",
                                id: 1,
                                ongoing: true,
                            }
                        ]
                    });
                }
            } catch (e) {
                console.error("Local notifications failed", e);
            }

            const performHeartbeat = async () => {
                if (!isActive) return;

                let found = false;
                try {
                    // Fetch active BLE tokens from backend
                    const tokenData = await apiRequest<{ active_tokens: string[] }>(
                        endpoints.sessionTokens(sessionId)
                    );
                    const activeTokens = (tokenData.active_tokens || []).map(t => t.toLowerCase());

                    if (activeTokens.length === 0) {
                        console.warn("No active BLE tokens for the session found on backend.");
                        throw new Error("No active BLE tokens available");
                    }

                    await BluetoothLowEnergy.initialize({ mode: 'central' });
                    
                    // Setup listener
                    if (scanListenerRef.current) await scanListenerRef.current.remove();
                    
                    scanListenerRef.current = await BluetoothLowEnergy.addListener('deviceScanned', (event: any) => {
                        const serviceUuids = event.device?.serviceUuids || [];
                        const hasMatchingToken = serviceUuids.some((uuid: string) => 
                            activeTokens.includes(uuid.toLowerCase())
                        );

                        if (hasMatchingToken) {
                            found = true;
                        }
                    });

                    await BluetoothLowEnergy.startScan();

                    // Scan for 10 seconds
                    await new Promise(resolve => setTimeout(resolve, 10000));
                    
                    await BluetoothLowEnergy.stopScan();
                    if (scanListenerRef.current) {
                        await scanListenerRef.current.remove();
                        scanListenerRef.current = null;
                    }

                    if (found) {
                        // Ping server
                        console.log("Sending heartbeat for session:", sessionId);
                        const nowString = new Date().toISOString();
                        await apiRequest(endpoints.attendanceHeartbeat, {
                            method: 'POST',
                            body: JSON.stringify({ session_id: sessionId })
                        });
                        lastSuccessfulPingRef.current = nowString;
                        failuresRef.current = 0; // reset
                    } else {
                        throw new Error("No signal found natively");
                    }
                } catch (e) {
                    console.error("Heartbeat scan failed or missed:", e);
                    failuresRef.current += 1;

                    if (failuresRef.current >= 2) {
                        // Stop tracking
                        if (intervalRef.current) clearInterval(intervalRef.current);
                        isActive = false;

                        // Clear verified session from localStorage since we are checking out
                        localStorage.removeItem('student_verified_session_id');

                        // Trigger Checkout on Backend!
                        const checkoutTime = lastSuccessfulPingRef.current;
                        console.warn(`[PresenceTracker] Missed 2 consecutive heartbeats. Initiating automatic checkout for time: ${checkoutTime}`);
                        
                        try {
                            await apiRequest(endpoints.attendanceCheckout, {
                                method: 'POST',
                                body: JSON.stringify({
                                    session_id: sessionId,
                                    checkout_time: checkoutTime
                                })
                            });
                            console.log(`[PresenceTracker] Automatic checkout completed for session ${sessionId}`);
                        } catch (checkoutError) {
                            console.error("[PresenceTracker] Automatic checkout request failed:", checkoutError);
                        }

                        // Notify user
                        try {
                            await LocalNotifications.schedule({
                                notifications: [
                                    {
                                        title: "Class Disconnected",
                                        body: "You have been checked out due to signal loss.",
                                        id: 2
                                    }
                                ]
                            });
                        } catch (err) { }
                    }
                }
            };

            // Run first loop immediately-ish (after 5s delay)
            setTimeout(() => { if (isActive) performHeartbeat(); }, 5000);

            // Every 3 minutes (180,000 ms)
            intervalRef.current = setInterval(performHeartbeat, 180000);
        };

        startTracking();

        return () => {
            isActive = false;
            if (intervalRef.current) clearInterval(intervalRef.current);
            if (scanListenerRef.current) scanListenerRef.current.remove();
            LocalNotifications.cancel({ notifications: [{ id: 1 }] }).catch(() => { });
        };
    }, [sessionId]);

    return null; // Hidden component
}
