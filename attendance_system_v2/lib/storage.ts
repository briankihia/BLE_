/**
 * Universal safe storage wrapper for Web, Capacitor, and Android/iOS
 * Falls back gracefully to localStorage or in-memory map.
 */

class SafeStorage {
    private memMap = new Map<string, string>();

    async get(key: string): Promise<string | null> {
        if (typeof window !== 'undefined' && window.localStorage) {
            try {
                return localStorage.getItem(key);
            } catch {}
        }
        return this.memMap.get(key) || null;
    }

    async set(key: string, value: string): Promise<void> {
        if (typeof window !== 'undefined' && window.localStorage) {
            try {
                localStorage.setItem(key, value);
            } catch {}
        }
        this.memMap.set(key, value);
    }

    async remove(key: string): Promise<void> {
        if (typeof window !== 'undefined' && window.localStorage) {
            try {
                localStorage.removeItem(key);
            } catch {}
        }
        this.memMap.delete(key);
    }
}

export const safeStorage = new SafeStorage();
