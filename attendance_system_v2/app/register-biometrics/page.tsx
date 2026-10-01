"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest, endpoints } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';


export default function RegisterBiometrics() {
    const [loading, setLoading] = useState(false);
    const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
    const router = useRouter();

    const handleRegister = async () => {
        setLoading(true);
        setStatus('idle');
        try {
            console.log("Starting Native Biometric Registration...");
            const { handleBiometricAuth } = await import('@/lib/biometrics');
            const { Device } = await import('@capacitor/device');
            const { NativeBiometric } = await import('@capgo/capacitor-native-biometric');

            // 1. Check if the phone supports it
            const info = await NativeBiometric.isAvailable();
            if (!info.isAvailable) throw new Error("Biometrics not supported");

            // 2. Ask user to scan to "Consent" to using it for the app
            const success = await handleBiometricAuth('Please scan your fingerprint to link this device to your account.');
            
            if (!success) {
                setStatus('idle');
                toast.info('Registration cancelled');
                setLoading(false);
                return;
            }

            console.log("Sending registration verification to backend...");
            // 3. Get the device's unique ID to link to the user
            const deviceId = await Device.getId();

            // 4. Update Django backend
            const verification = await apiRequest(endpoints.registerBiometricVerify, {
                method: 'POST',
                body: JSON.stringify({
                    device_id: deviceId.identifier,
                    biometric_type: info.biometryType,
                    status: 'success',
                    device: 'native_biometric'
                }),
                credentials: 'include',
            });
            console.log("5. Verification Response:", verification);

            toast.success('Device registered successfully!');
            setStatus('success');

            // Redirect after short delay
            setTimeout(() => {
                router.push('/');
            }, 2000);

        } catch (error: any) {
            console.error('Registration failed', error);
            setStatus('error');
            toast.error(error.message || 'Failed to register device');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="flex min-h-screen items-center justify-center p-4 bg-gray-50 dark:bg-gray-900">
            <Card className="w-full max-w-md">
                <CardHeader>
                    <CardTitle>Register Device</CardTitle>
                    <CardDescription>
                        Register this device for biometric attendance verification.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg text-sm text-blue-700 dark:text-blue-300 space-y-2">
                        <p>
                            Please ensure you are on your primary device. This action links your account exclusively to this phone.
                        </p>
                        <p className="text-xs text-blue-600/80 dark:text-blue-400/80">
                            Note: Once registered, you cannot register another device without your Lecturer or Administrator resetting your device binding.
                        </p>
                    </div>

                    <Button
                        onClick={handleRegister}
                        className="w-full"
                        disabled={loading || status === 'success'}
                    >
                        {loading ? 'Registering...' : status === 'success' ? 'Registered!' : 'Register Biometrics'}
                    </Button>

                    <Button
                        variant="ghost"
                        className="w-full mt-2"
                        onClick={() => router.back()}
                    >
                        Cancel
                    </Button>
                </CardContent>
            </Card>
        </div>
    );
}
