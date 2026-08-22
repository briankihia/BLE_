'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, CardFooter } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiRequest, endpoints } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { Fingerprint, CheckCircle } from 'lucide-react';

export default function RegisterPage() {
    const [step, setStep] = useState<'details' | 'biometric'>('details');
    const [formData, setFormData] = useState({
        username: '',
        email: '',
        password: '',
        confirmPassword: '',
        first_name: '',
        last_name: '',
        role: 'STUDENT', // Default role
    });
    const [loading, setLoading] = useState(false);
    const router = useRouter();
    const { login } = useAuth();

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        setFormData({ ...formData, [e.target.id]: e.target.value });
    };

    const handleRegister = async (e: React.FormEvent) => {
        e.preventDefault();
        if (formData.password !== formData.confirmPassword) {
            toast.error('Passwords do not match');
            return;
        }

        setLoading(true);

        try {
            // Get or create a device ID for "primary_device_id"
            let deviceId = localStorage.getItem('device_id');
            if (!deviceId) {
                deviceId = crypto.randomUUID();
                localStorage.setItem('device_id', deviceId);
                console.log('[Register] Generated new device ID:', deviceId);
            } else {
                console.log('[Register] Using existing device ID:', deviceId);
            }

            const payload = {
                username: formData.username,
                email: formData.email,
                password: formData.password,
                role: formData.role,
                first_name: formData.first_name,
                last_name: formData.last_name,
            };

            await apiRequest(endpoints.register, {
                method: 'POST',
                body: JSON.stringify(payload),
            });

            console.log('[Register] Account created. Auto-logging in...');

            // Auto-login
            const loginData = await apiRequest<{ access: string; refresh: string }>(endpoints.login, {
                method: 'POST',
                body: JSON.stringify({ username: formData.username, password: formData.password }),
            });

            // Fetch profile
            const user = await apiRequest<any>(endpoints.profile, {
                token: loginData.access,
            });

            if (user.role) {
                user.role = user.role.toLowerCase();
            }

            // Log in but bypass home page redirect to allow biometrics step to render
            login(loginData.access, loginData.refresh, user, false);
            toast.success('Account created!');

            // Move to step 2 if student, otherwise finish
            if (formData.role === 'STUDENT') {
                setStep('biometric');
            } else {
                router.push('/');
            }

        } catch (error: any) {
            console.error('[Register] Error:', error);
            toast.error(error.message || 'Registration failed');
        } finally {
            setLoading(false);
        }
    };

    const handleBiometricRegister = async () => {
        setLoading(true);
        try {
            const { handleBiometricAuth } = await import('@/lib/biometrics');
            const { Device } = await import('@capacitor/device');
            const { NativeBiometric } = await import('@capgo/capacitor-native-biometric');

            // 1. Check if the phone supports it
            const info = await NativeBiometric.isAvailable();
            if (!info.isAvailable) throw new Error("Biometrics not supported on this device");

            // 2. Ask user to scan to "Consent"
            const success = await handleBiometricAuth('Please scan your fingerprint to link this device to your account.');
            
            if (!success) {
                toast.info('Registration cancelled');
                setLoading(false);
                return;
            }

            // 3. Get the device's unique ID
            const deviceId = await Device.getId();

            // 4. Update Backend
            await apiRequest(endpoints.registerBiometricVerify, {
                method: 'POST',
                body: JSON.stringify({
                    device_id: deviceId.identifier,
                    biometric_type: info.biometryType,
                }),
                credentials: 'include',
            });

            toast.success('Biometric Registered! Redirecting...');
            setTimeout(() => {
                router.push('/');
            }, 1500);

        } catch (error: any) {
            console.error('Biometric registration failed', error);
            toast.error(error.message || 'Failed to register biometrics');
        } finally {
            setLoading(false);
        }
    };

    const skipBiometric = () => {
        router.push('/');
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4 py-8">
            <Card className="w-full max-w-md">
                <CardHeader className="space-y-1">
                    <CardTitle className="text-2xl font-bold text-center">
                        {step === 'details' ? 'Create an Account' : 'Secure Your Account'}
                    </CardTitle>
                    <CardDescription className="text-center">
                        {step === 'details'
                            ? 'Enter your details to create your account'
                            : 'Register your fingerprint or face ID for easier attendance'}
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    {step === 'details' ? (
                        <form onSubmit={handleRegister} className="space-y-4">
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="first_name">First Name</Label>
                                    <Input
                                        id="first_name"
                                        value={formData.first_name}
                                        onChange={handleChange}
                                        required
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="last_name">Last Name</Label>
                                    <Input
                                        id="last_name"
                                        value={formData.last_name}
                                        onChange={handleChange}
                                        required
                                    />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="username">Username</Label>
                                <Input
                                    id="username"
                                    value={formData.username}
                                    onChange={handleChange}
                                    required
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="email">Email</Label>
                                <Input
                                    id="email"
                                    type="email"
                                    placeholder="m@example.com"
                                    value={formData.email}
                                    onChange={handleChange}
                                    required
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="role">Role</Label>
                                <select
                                    id="role"
                                    value={formData.role}
                                    onChange={handleChange}
                                    className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    <option value="STUDENT">Student</option>
                                    <option value="LECTURER">Lecturer</option>
                                    <option value="ADMIN">Admin</option>
                                </select>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="password">Password</Label>
                                <Input
                                    id="password"
                                    type="password"
                                    value={formData.password}
                                    onChange={handleChange}
                                    required
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="confirmPassword">Confirm Password</Label>
                                <Input
                                    id="confirmPassword"
                                    type="password"
                                    value={formData.confirmPassword}
                                    onChange={handleChange}
                                    required
                                />
                            </div>

                            <Button type="submit" className="w-full" disabled={loading}>
                                {loading ? 'Creating Account...' : 'Next'}
                            </Button>
                        </form>
                    ) : (
                        <div className="space-y-6 text-center py-4">
                            <div className="mx-auto w-24 h-24 bg-blue-50 dark:bg-blue-900/20 rounded-full flex items-center justify-center">
                                <Fingerprint className="w-12 h-12 text-blue-500" />
                            </div>

                            <div className="space-y-2">
                                <h3 className="font-medium">Why register biometrics?</h3>
                                <p className="text-sm text-muted-foreground">
                                    We use your device's secure hardware (FaceID, TouchID) to verify your presence in class.
                                    This prevents attendance fraud and speeds up check-in.
                                </p>
                            </div>

                            <div className="space-y-3 pt-4">
                                <Button
                                    onClick={handleBiometricRegister}
                                    className="w-full"
                                    disabled={loading}
                                >
                                    {loading ? 'Waiting for device...' : 'Register Biometrics'}
                                </Button>

                                <Button
                                    variant="ghost"
                                    onClick={skipBiometric}
                                    className="w-full"
                                >
                                    Skip for now
                                </Button>
                            </div>
                        </div>
                    )}
                </CardContent>
                {step === 'details' && (
                    <CardFooter className="justify-center">
                        <p className="text-sm text-gray-500">
                            Already have an account? <Link href="/login" className="text-blue-600 hover:underline">Sign In</Link>
                        </p>
                    </CardFooter>
                )}
            </Card>
        </div>
    );
}
