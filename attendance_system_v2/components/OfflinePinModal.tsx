'use client';

import React, { useState } from 'react';
import { setOfflinePin } from '@/lib/offlineAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { KeyRound, Check, X, ShieldCheck } from 'lucide-react';

interface OfflinePinModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess?: () => void;
}

export default function OfflinePinModal({ isOpen, onClose, onSuccess }: OfflinePinModalProps) {
    const [pin, setPin] = useState('');
    const [confirmPin, setConfirmPin] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    if (!isOpen) return null;

    const handleSavePin = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        if (pin.length < 4 || pin.length > 8) {
            setError('PIN must be between 4 and 8 digits');
            return;
        }

        if (pin !== confirmPin) {
            setError('PINs do not match');
            return;
        }

        setIsSubmitting(true);
        try {
            await setOfflinePin(pin);
            toast.success('Offline PIN configured successfully! You can now unlock Attenda offline.');
            if (onSuccess) onSuccess();
            onClose();
        } catch (err: any) {
            console.error('Failed to set PIN:', err);
            setError(err.message || 'Failed to save offline PIN');
            toast.error(err.message || 'Failed to save offline PIN');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm bg-[#131519] border border-[#1C1F25] rounded-2xl p-6 shadow-2xl relative text-[#F2F3EF] animate-in fade-in zoom-in-95 duration-200">
                <button
                    onClick={onClose}
                    className="absolute top-4 right-4 text-[#8A8F99] hover:text-white p-1 rounded-lg transition-colors"
                >
                    <X size={18} />
                </button>

                <div className="flex flex-col items-center text-center space-y-2 mb-5">
                    <div className="w-12 h-12 rounded-xl bg-[#2B3163] flex items-center justify-center border border-[#34397A] text-[#8C97FF]">
                        <KeyRound size={22} />
                    </div>
                    <h3 className="font-display font-semibold text-lg text-[#F2F3EF]">Set Offline PIN</h3>
                    <p className="text-xs text-[#8A8F99] max-w-[240px]">
                        Create a 4–6 digit security PIN to sign in and take attendance when there is no internet connection.
                    </p>
                </div>

                {error && (
                    <div className="mb-4 p-2.5 rounded-lg bg-[#E5484D]/10 border border-[#E5484D]/30 text-[#E5484D] text-xs text-center">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSavePin} className="space-y-4">
                    <div className="space-y-1.5">
                        <Label htmlFor="new-pin" className="text-xs font-mono text-[#8A8F99]">New Offline PIN (4–8 Digits)</Label>
                        <Input
                            id="new-pin"
                            type="password"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={8}
                            placeholder="••••"
                            value={pin}
                            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                            required
                            className="bg-[#191C22] border-[#24272E] text-center tracking-widest text-lg font-mono text-[#F2F3EF] placeholder:text-[#4B505A] rounded-xl h-11"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="confirm-pin" className="text-xs font-mono text-[#8A8F99]">Confirm PIN</Label>
                        <Input
                            id="confirm-pin"
                            type="password"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={8}
                            placeholder="••••"
                            value={confirmPin}
                            onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                            required
                            className="bg-[#191C22] border-[#24272E] text-center tracking-widest text-lg font-mono text-[#F2F3EF] placeholder:text-[#4B505A] rounded-xl h-11"
                        />
                    </div>

                    <div className="pt-2 flex gap-2">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={onClose}
                            className="flex-1 text-[#8A8F99] hover:bg-[#191C22] rounded-xl"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={isSubmitting || pin.length < 4}
                            className="flex-1 bg-[#5B6EF5] hover:bg-[#5B6EF5]/90 text-white font-medium rounded-xl shadow-md"
                        >
                            {isSubmitting ? 'Saving...' : 'Save PIN'}
                        </Button>
                    </div>
                </form>

                <div className="mt-4 pt-3 border-t border-[#1C1F25] flex items-center justify-center gap-1.5 text-[11px] text-[#4B505A]">
                    <ShieldCheck size={13} className="text-[#3ED6B8]" />
                    <span>Protected with PBKDF2 on-device encryption</span>
                </div>
            </div>
        </div>
    );
}
