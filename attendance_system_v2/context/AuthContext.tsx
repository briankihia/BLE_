'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { apiRequest, endpoints } from '@/lib/api';

interface User {
    id: number;
    email: string;
    first_name: string;
    last_name: string;
    role: 'student' | 'lecturer' | 'admin';
    primary_device_id?: string;
    tenant_type?: 'CAMPUS' | 'ENTERPRISE';
    tenant_name?: string;
    profile_data?: any;
}

interface AuthContextType {
    user: User | null;
    token: string | null;
    login: (accessToken: string, refreshToken: string, user: User, shouldRedirect?: boolean) => void;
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

    const login = (accessToken: string, refreshToken: string, newUser: User, shouldRedirect = true) => {
        console.log('[AuthContext] Login called for:', newUser.email);
        setToken(accessToken);
        setRefreshToken(refreshToken);
        setUser(newUser);
        localStorage.setItem('auth_token', accessToken);
        localStorage.setItem('auth_refresh', refreshToken);
        localStorage.setItem('auth_user', JSON.stringify(newUser));
        toast.success(`Welcome back, ${newUser.first_name}!`);
        if (shouldRedirect) {
            router.push('/'); // Redirect to dashboard
        }
    };

    const register = async (data: any) => {
        // Just a helper wrapper, primarily useful if we want to auto-login here
        // But for now, just proxy apiRequest
        // Note to future self: Move API call here if consistent register logic is needed
        // For now, allow direct API call or use apiRequest directly in component
        // Actually, let's implement the full flow for consistency
        throw new Error("Use apiRequest directly for now or implement full register logic here");
    };

    // We'll keep register flexible for now as implemented in page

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
        <AuthContext.Provider value={{ user, token, login, register: async () => { }, logout, isLoading, fetchProfile }}>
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

