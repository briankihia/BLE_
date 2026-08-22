'use client';

import React, { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiRequest, endpoints } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import Link from 'next/link';

export default function LoginPage() {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const { login } = useAuth();

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);

        try {
            const payload = { username, password };
            console.log('[Login] Submitting payload:', payload);

            const data = await apiRequest<{ access: string; refresh: string }>(endpoints.login, {
                method: 'POST',
                body: JSON.stringify(payload),
            });

            console.log('[Login] Success, received data:', data);

            console.log('[Login] Success, received tokens. Fetching profile...');

            // Fetch user profile using the new token
            const user = await apiRequest<any>(endpoints.profile, {
                token: data.access, // explicit token since it might not be in localStorage yet/context update is async-ish for this flow
            });

            // Normalize role to lowercase to match frontend expectations ('student' | 'lecturer')
            if (user.role) {
                user.role = user.role.toLowerCase();
            }

            console.log('[Login] Fetched user profile:', user);
            login(data.access, data.refresh, user);

        } catch (error: any) {
            console.error('[Login] Error:', error);
            toast.error(error.message || 'Invalid username or password');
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
                            <path d="M6.5 6.5l11 11L12 22V2l5.5 5.5-11 11"/>
                        </svg>
                    </div>
                    <div className="font-display font-bold text-2xl text-[#F2F3EF] tracking-tight">Attenda</div>
                    <p className="font-mono text-[10px] text-[#4B505A] tracking-wider uppercase">
                        PROXIMITY & BIOMETRIC CHECK-IN
                    </p>
                </div>

                <form onSubmit={handleLogin} className="space-y-4 pt-2">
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
                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full h-11 mt-2 bg-[#5B6EF5] hover:bg-[#5B6EF5]/90 text-white font-display font-semibold rounded-xl text-sm transition-all shadow-md active:scale-95 disabled:opacity-50"
                    >
                        {loading ? 'Authenticating...' : 'Sign In'}
                    </button>
                </form>
            </div>
        </div>
    );
}
