'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiRequest, endpoints } from '@/lib/api';
import {
    hasOfflineVault,
    getOfflineUserMetadata,
    unlockWithOfflinePin,
    unlockWithOfflinePassword,
} from '@/lib/offlineAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { KeyRound, WifiOff, ShieldCheck, ArrowRight, UserCheck } from 'lucide-react';

export default function LoginPage() {
    const [authMode, setAuthMode] = useState<'ONLINE' | 'OFFLINE_PIN' | 'OFFLINE_PASSWORD'>('ONLINE');
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [pin, setPin] = useState('');
    const [loading, setLoading] = useState(false);
    const [cachedUser, setCachedUser] = useState<{ username: string; fullName: string; role: string; hasPin: boolean } | null>(null);
    const { login, loginOffline } = useAuth();

    useEffect(() => {
        const checkVault = async () => {
            const hasVault = await hasOfflineVault();
            if (hasVault) {
                const meta = await getOfflineUserMetadata();
                setCachedUser(meta);
                if (meta?.username && !username) {
                    setUsername(meta.username);
                }
            }
        };
        checkVault();
    }, []);

    const handleOnlineLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);

        try {
            const payload = { username, password };
            console.log('[Login] Submitting payload to API:', payload);

            const data = await apiRequest<{ access: string; refresh: string; user?: any }>(endpoints.login, {
                method: 'POST',
                body: JSON.stringify(payload),
            });

            console.log('[Login] Success, processing profile...');

            // Use the consolidated user profile if provided by the login endpoint,
            // otherwise fallback to a separate GET profile request.
            let user = data.user;
            if (!user) {
                user = await apiRequest<any>(endpoints.profile, {
                    token: data.access,
                });
            }

            if (user && user.role) {
                user.role = user.role.toLowerCase();
            }

            console.log('[Login] Authenticated user profile:', user);
            login(data.access, data.refresh, user, true, password);

        } catch (error: any) {
            console.error('[Login] Error:', error);
            const isNetworkError = error.message?.includes('Network') ||
                error.message?.includes('Failed to fetch') ||
                error.message?.includes('Load failed') ||
                error.name === 'TypeError';

            if (isNetworkError && cachedUser) {
                toast.error('Network unreachable. Switching to offline authentication mode.');
                setAuthMode(cachedUser.hasPin ? 'OFFLINE_PIN' : 'OFFLINE_PASSWORD');
            } else {
                toast.error(error.message || 'Invalid username or password');
            }
        } finally {
            setLoading(false);
        }
    };

    const handleOfflinePinUnlock = async (e: React.FormEvent) => {
        e.preventDefault();
        if (pin.length < 4) {
            toast.error('Please enter your 4–8 digit PIN');
            return;
        }

        setLoading(true);
        try {
            const result = await unlockWithOfflinePin(pin);
            if (result.success && result.user) {
                loginOffline(result.user, result.token);
            } else {
                toast.error(result.error || 'Incorrect Offline PIN');
            }
        } catch (err: any) {
            console.error('[Login] Offline PIN unlock failed:', err);
            toast.error(err.message || 'Verification failed');
        } finally {
            setLoading(false);
        }
    };

    const handleOfflinePasswordUnlock = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const result = await unlockWithOfflinePassword(password);
            if (result.success && result.user) {
                loginOffline(result.user, result.token);
            } else {
                toast.error(result.error || 'Incorrect Offline Password');
            }
        } catch (err: any) {
            console.error('[Login] Offline Password unlock failed:', err);
            toast.error(err.message || 'Verification failed');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-[#0A0B0D] px-4 py-8 text-[#F2F3EF]">
            <div className="w-full max-w-md bg-[#131519] border border-[#1C1F25] rounded-[18px] p-7 shadow-2xl space-y-6">
                {/* Brand Header */}
                <div className="flex flex-col items-center text-center space-y-2">
                    <div className="w-12 h-12 rounded-xl bg-[#2B3163] flex items-center justify-center border border-[#34397A] shadow-md mb-1">
                        <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="#8C97FF" strokeWidth="2" strokeLinecap="round">
                            <path d="M6.5 6.5l11 11L12 22V2l5.5 5.5-11 11" />
                        </svg>
                    </div>
                    <div className="font-display font-bold text-2xl text-[#F2F3EF] tracking-tight">Attenda</div>
                    <p className="font-mono text-[10px] text-[#4B505A] tracking-wider uppercase">
                        PROXIMITY & BIOMETRIC CHECK-IN
                    </p>
                </div>

                {/* Mode Selector Pill if offline profile exists */}
                {cachedUser && (
                    <div className="grid grid-cols-2 gap-1 bg-[#191C22] p-1 rounded-xl border border-[#24272E]">
                        <button
                            type="button"
                            onClick={() => setAuthMode('ONLINE')}
                            className={`py-2 text-xs font-medium rounded-lg transition-all ${
                                authMode === 'ONLINE'
                                    ? 'bg-[#2B3163] text-[#AEB8FF] shadow-sm'
                                    : 'text-[#8A8F99] hover:text-[#F2F3EF]'
                            }`}
                        >
                            Online Cloud
                        </button>
                        <button
                            type="button"
                            onClick={() => setAuthMode(cachedUser.hasPin ? 'OFFLINE_PIN' : 'OFFLINE_PASSWORD')}
                            className={`py-2 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-all ${
                                authMode !== 'ONLINE'
                                    ? 'bg-[#2B3163] text-[#AEB8FF] shadow-sm'
                                    : 'text-[#8A8F99] hover:text-[#F2F3EF]'
                            }`}
                        >
                            <WifiOff size={13} className="text-[#3ED6B8]" />
                            <span>Offline PIN / Vault</span>
                        </button>
                    </div>
                )}

                {/* Mode: ONLINE SIGN-IN */}
                {authMode === 'ONLINE' && (
                    <form onSubmit={handleOnlineLogin} className="space-y-4 pt-1">
                        <div className="space-y-1.5">
                            <Label htmlFor="username" className="text-xs font-mono text-[#8A8F99]">Username</Label>
                            <Input
                                id="username"
                                type="text"
                                placeholder="e.g. testuser"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                required
                                className="bg-[#191C22] border-[#24272E] text-[#F2F3EF] placeholder:text-[#4B505A] rounded-xl h-11 text-sm focus:border-[#5B6EF5] font-display"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="password" className="text-xs font-mono text-[#8A8F99]">Password</Label>
                            <Input
                                id="password"
                                type="password"
                                placeholder="••••••••"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                                className="bg-[#191C22] border-[#24272E] text-[#F2F3EF] placeholder:text-[#4B505A] rounded-xl h-11 text-sm focus:border-[#5B6EF5]"
                            />
                        </div>
                        <Button
                            type="submit"
                            disabled={loading}
                            className="w-full h-11 mt-2 bg-[#5B6EF5] hover:bg-[#5B6EF5]/90 text-white font-display font-semibold rounded-xl text-sm transition-all shadow-md active:scale-95 disabled:opacity-50"
                        >
                            {loading ? 'Authenticating...' : 'Sign In'}
                        </Button>
                    </form>
                )}

                {/* Mode: OFFLINE PIN UNLOCK (METHOD B) */}
                {authMode === 'OFFLINE_PIN' && cachedUser && (
                    <form onSubmit={handleOfflinePinUnlock} className="space-y-4 pt-1">
                        <div className="p-3 bg-[#191C22] border border-[#24272E] rounded-xl flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-[#2B3163] flex items-center justify-center text-[#AEB8FF]">
                                    <UserCheck size={16} />
                                </div>
                                <div>
                                    <div className="text-xs font-semibold text-[#F2F3EF]">{cachedUser.fullName}</div>
                                    <div className="text-[10px] font-mono text-[#8A8F99] uppercase tracking-wider">{cachedUser.role} · Cached Vault</div>
                                </div>
                            </div>
                            <span className="text-[10px] font-mono bg-[#173F38] text-[#3ED6B8] border border-[#3ED6B8]/30 px-2 py-0.5 rounded-md">
                                OFFLINE
                            </span>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="pin" className="text-xs font-mono text-[#8A8F99] flex items-center justify-between">
                                <span>Enter 4–8 Digit Offline PIN</span>
                                <button
                                    type="button"
                                    onClick={() => setAuthMode('OFFLINE_PASSWORD')}
                                    className="text-[11px] text-[#8C97FF] hover:underline"
                                >
                                    Use Password instead
                                </button>
                            </Label>
                            <Input
                                id="pin"
                                type="password"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                maxLength={8}
                                placeholder="••••"
                                value={pin}
                                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                                autoFocus
                                required
                                className="bg-[#191C22] border-[#24272E] text-center tracking-widest text-xl font-mono text-[#F2F3EF] placeholder:text-[#4B505A] rounded-xl h-12 focus:border-[#3ED6B8]"
                            />
                        </div>

                        <Button
                            type="submit"
                            disabled={loading || pin.length < 4}
                            className="w-full h-11 mt-2 bg-[#3ED6B8] hover:bg-[#3ED6B8]/90 text-black font-display font-semibold rounded-xl text-sm transition-all shadow-md active:scale-95 disabled:opacity-50"
                        >
                            {loading ? 'Verifying PIN...' : 'Unlock Attenda (Offline)'}
                        </Button>
                    </form>
                )}

                {/* Mode: OFFLINE PASSWORD UNLOCK */}
                {authMode === 'OFFLINE_PASSWORD' && cachedUser && (
                    <form onSubmit={handleOfflinePasswordUnlock} className="space-y-4 pt-1">
                        <div className="p-3 bg-[#191C22] border border-[#24272E] rounded-xl flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-[#2B3163] flex items-center justify-center text-[#AEB8FF]">
                                    <UserCheck size={16} />
                                </div>
                                <div>
                                    <div className="text-xs font-semibold text-[#F2F3EF]">{cachedUser.fullName}</div>
                                    <div className="text-[10px] font-mono text-[#8A8F99] uppercase tracking-wider">{cachedUser.username}</div>
                                </div>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="offline-pass" className="text-xs font-mono text-[#8A8F99] flex items-center justify-between">
                                <span>Account Password (PBKDF2 Hash)</span>
                                {cachedUser.hasPin && (
                                    <button
                                        type="button"
                                        onClick={() => setAuthMode('OFFLINE_PIN')}
                                        className="text-[11px] text-[#8C97FF] hover:underline"
                                    >
                                        Use PIN instead
                                    </button>
                                )}
                            </Label>
                            <Input
                                id="offline-pass"
                                type="password"
                                placeholder="••••••••"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                autoFocus
                                required
                                className="bg-[#191C22] border-[#24272E] text-[#F2F3EF] placeholder:text-[#4B505A] rounded-xl h-11 text-sm focus:border-[#5B6EF5]"
                            />
                        </div>

                        <Button
                            type="submit"
                            disabled={loading}
                            className="w-full h-11 mt-2 bg-[#3ED6B8] hover:bg-[#3ED6B8]/90 text-black font-display font-semibold rounded-xl text-sm transition-all shadow-md active:scale-95 disabled:opacity-50"
                        >
                            {loading ? 'Verifying Password...' : 'Unlock Session'}
                        </Button>
                    </form>
                )}

                <div className="pt-2 flex items-center justify-center gap-1.5 text-[11px] text-[#4B505A]">
                    <ShieldCheck size={13} className="text-[#3ED6B8]" />
                    <span>Salted PBKDF2 On-Device Security (Method B)</span>
                </div>
            </div>
        </div>
    );
}
