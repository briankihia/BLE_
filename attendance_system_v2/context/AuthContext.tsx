'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { apiRequest, endpoints } from '@/lib/api';

import { saveOfflineCredentials } from '@/lib/offlineAuth';
import { syncOfflineData } from '@/lib/offlineSync';

interface User {
    id: number;
    username?: string;
    email: string;
    first_name: string;
    last_name: string;
    role: 'student' | 'lecturer' | 'admin';
    primary_device_id?: string;
    tenant_type?: 'CAMPUS' | 'ENTERPRISE';
    tenant_name?: string;
    profile_data?: any;
    is_offline?: boolean;
}

interface AuthContextType {
    user: User | null;
    token: string | null;
    login: (accessToken: string, refreshToken: string, user: User, shouldRedirect?: boolean, password?: string) => void;
    loginOffline: (user: User, token?: string, shouldRedirect?: boolean) => void;
    register: (data: any) => Promise<void>;
    logout: () => void;
    isLoading: boolean;
    fetchProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [token, setToken] = useState<string | null>(null);
    const [refreshToken, setRefreshToken] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const router = useRouter();

    useEffect(() => {
        // Check for stored token on mount
        const storedToken = localStorage.getItem('auth_token');
        const storedRefresh = localStorage.getItem('auth_refresh');
        const storedUser = localStorage.getItem('auth_user');

        console.log('[AuthContext] Initializing...', { hasToken: !!storedToken, hasUser: !!storedUser });

        if (storedToken && storedUser) {
            try {
                const parsedUser = JSON.parse(storedUser);
                // Normalize role on restore
                if (parsedUser.role) {
                    parsedUser.role = parsedUser.role.toLowerCase();
                }
                setToken(storedToken);
                if (storedRefresh) setRefreshToken(storedRefresh);
                setUser(parsedUser);
                console.log('[AuthContext] Restored session for:', parsedUser.email);
            } catch (e) {
                console.error('[AuthContext] Failed to parse stored user', e);
                localStorage.removeItem('auth_token');
                localStorage.removeItem('auth_refresh');
                localStorage.removeItem('auth_user');
            }
        } else {
            console.log('[AuthContext] No valid session found');
        }
        setIsLoading(false);
    }, []);

    // Sync token state on background automatic token refresh / logout
    useEffect(() => {
        const handleTokenRefreshed = (e: any) => {
            if (e.detail) {
                setToken(e.detail);
                const storedRefresh = localStorage.getItem('auth_refresh');
                if (storedRefresh) setRefreshToken(storedRefresh);
            }
        };

        const handleLoggedOut = () => {
            setToken(null);
            setRefreshToken(null);
            setUser(null);
            toast.error('Session expired. Please log in again.');
            router.push('/login');
        };

        window.addEventListener('auth:token-refreshed' as any, handleTokenRefreshed);
        window.addEventListener('auth:logged-out' as any, handleLoggedOut);

        return () => {
            window.removeEventListener('auth:token-refreshed' as any, handleTokenRefreshed);
            window.removeEventListener('auth:logged-out' as any, handleLoggedOut);
        };
    }, [router]);

    // Automatic Cloud Reconciliation: Sync pending offline sessions & tickets when online
    useEffect(() => {
        const triggerBackgroundSync = async () => {
            if (typeof window !== 'undefined' && navigator.onLine && (token || localStorage.getItem('auth_token'))) {
                try {
                    const res = await syncOfflineData();
                    if (res.success && (res.syncedSessions > 0 || res.syncedRecords > 0)) {
                        toast.success(`Cloud Reconciled: Synced ${res.syncedSessions} session(s) & ${res.syncedRecords} check-in(s).`);
                    }
                } catch (err) {
                    console.warn('[AutoSync] Reconciliation skipped:', err);
                }
            }
        };

        const timer = setTimeout(triggerBackgroundSync, 3000);
        const handleOnline = () => triggerBackgroundSync();

        window.addEventListener('online', handleOnline);
        const interval = setInterval(triggerBackgroundSync, 60000);

        return () => {
            clearTimeout(timer);
            window.removeEventListener('online', handleOnline);
            clearInterval(interval);
        };
    }, [token]);

    const login = (accessToken: string, refreshToken: string, newUser: User, shouldRedirect = true, password?: string) => {
        console.log('[AuthContext] Login called for:', newUser.email);
        setToken(accessToken);
        setRefreshToken(refreshToken);
        setUser(newUser);
        localStorage.setItem('auth_token', accessToken);
        localStorage.setItem('auth_refresh', refreshToken);
        localStorage.setItem('auth_user', JSON.stringify(newUser));
        
        // Seed/update offline credentials vault in background
        saveOfflineCredentials({
            user: newUser,
            password,
            token: accessToken,
            refreshToken
        }).catch(err => console.warn('[AuthContext] Failed to seed offline vault:', err));

        toast.success(`Welcome back, ${newUser.first_name}!`);
        if (shouldRedirect) {
            router.push('/'); // Redirect to dashboard
        }
    };

    const loginOffline = (offlineUser: User, offlineToken?: string, shouldRedirect = true) => {
        console.log('[AuthContext] Offline login for:', offlineUser.username || offlineUser.email);
        const userObj: User = {
            ...offlineUser,
            is_offline: true,
        };
        setUser(userObj);
        if (offlineToken) {
            setToken(offlineToken);
            localStorage.setItem('auth_token', offlineToken);
        }
        localStorage.setItem('auth_user', JSON.stringify(userObj));
        toast.success(`Offline access unlocked for ${offlineUser.first_name || offlineUser.username}!`);
        if (shouldRedirect) {
            router.push('/');
        }
    };

    const register = async (data: any) => {
        throw new Error("Use apiRequest directly for now or implement full register logic here");
    };

    const fetchProfile = async () => {
        try {
            const currentToken = token || localStorage.getItem('auth_token');
            if (!currentToken) return;

            const updatedUser = await apiRequest<User>(endpoints.profile, {
                token: currentToken
            });

            if (updatedUser) {
                if (updatedUser.role) updatedUser.role = updatedUser.role.toLowerCase() as any;
                setUser(updatedUser);
                localStorage.setItem('auth_user', JSON.stringify(updatedUser));
                console.log('[AuthContext] Profile updated');
            }
        } catch (e) {
            console.error('[AuthContext] Failed to fetch profile', e);
        }
    };

    const logout = () => {
        console.log('[AuthContext] Logout called');
        setToken(null);
        setRefreshToken(null);
        setUser(null);
        localStorage.removeItem('auth_token');
        localStorage.removeItem('auth_refresh');
        localStorage.removeItem('auth_user');
        toast.info('Logged out successfully');
        router.push('/login');
    };

    return (
        <AuthContext.Provider value={{ user, token, login, loginOffline, register: async () => { }, logout, isLoading, fetchProfile }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}


