'use client';

import { useState, useEffect } from 'react';
import { Fingerprint, Eye } from 'lucide-react';
import BiometricPrompt from './BiometricPrompt';
import Link from 'next/link';

export default function StudentView() {
  const [showBiometricUnlock, setShowBiometricUnlock] = useState(false);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [qrFlash, setQrFlash] = useState(false);
  const [unlockedBiometric, setUnlockedBiometric] = useState(false);
  const [biometricMode, setBiometricMode] = useState<'fingerprint' | 'face'>('fingerprint');
  const [facePrompt, setFacePrompt] = useState('Blink to Verify');

  // Simulate QR code flashing every 2 seconds
  useEffect(() => {
    const qrInterval = setInterval(() => {
      setQrFlash(true);
      setTimeout(() => setQrFlash(false), 600);
    }, 3000);
    return () => clearInterval(qrInterval);
  }, []);

  // Handle Real Biometric Trigger
  const handleBiometricTrigger = (sid: number) => {
    setSessionId(sid);
    setShowBiometricUnlock(true);
    setUnlockedBiometric(false);
  };

  // Simulate biometric signal received
  const handleSimulateSignal = () => {
    // For manual testing without backend
    setSessionId(12345);
    setShowBiometricUnlock(true);
    setUnlockedBiometric(false);
  };

  // Callback for successful verification
  const handleVerificationSuccess = () => {
    setUnlockedBiometric(true);
    setTimeout(() => {
      setShowBiometricUnlock(false);
      setSessionId(null);
    }, 2000);
  };

  const handleVerificationCancel = () => {
    setShowBiometricUnlock(false);
    setSessionId(null);
  };

  // Simulate fingerprint/face unlock
  const handleBiometricUnlock = () => {
    setUnlockedBiometric(true);
    setTimeout(() => {
      setShowBiometricUnlock(false);
      alert('✓ Attendance Marked Successfully!');
    }, 1500);
  };

  const toggleBiometricMode = () => {
    setBiometricMode(biometricMode === 'fingerprint' ? 'face' : 'fingerprint');
    if (biometricMode === 'fingerprint') {
      setFacePrompt('Align Your Face');
    } else {
      setFacePrompt('Blink to Verify');
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4 pb-[calc(6rem+env(safe-area-inset-bottom,0px))]">
      {/* Status Indicator */}
      <div className="mb-8 text-center">
        <div className="inline-flex items-center gap-2 px-4 py-2 bg-muted rounded-full text-sm">
          <div className="w-2 h-2 bg-accent rounded-full animate-pulse"></div>
          <span className="text-muted-foreground">
            {showBiometricUnlock ? 'Unlock with Biometric' : 'Awaiting Lecturer Scan'}
          </span>
        </div>
      </div>

      {/* Smart Card Area - Removed Live QR Generator */}
      <div className="w-full max-w-sm mb-8 text-center text-muted-foreground p-8 bg-card rounded-2xl border border-border">
        Waiting for Lecturer BLE Broadcast...
      </div>

      {/* Guest Mode Toggle */}
      <button
        onClick={toggleBiometricMode}
        className="text-sm text-blue-400 hover:text-blue-300 mb-6 transition-colors"
      >
        Switch to {biometricMode === 'fingerprint' ? 'Face Liveness' : 'Fingerprint'} Mode
      </button>

      {/* Register Device Button */}
      <div className="mb-4">
        <Link href="/register-biometrics">
          <button className="px-6 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-medium transition-all text-sm">
            Register This Device
          </button>
        </Link>
      </div>

      {/* Trigger Biometric Unlock Button */}
      {!showBiometricUnlock && (
        <button
          onClick={handleSimulateSignal}
          className="px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-all hover:shadow-lg hover:shadow-blue-600/50"
        >
          Simulate Lecturer Signal
        </button>
      )}

      {/* Biometric Unlock Overlay */}
      {showBiometricUnlock && sessionId && (
        <BiometricPrompt
          sessionId={sessionId}
          hasFaceRegistered={false}
          hasFingerprintRegistered={false}
          onSuccess={handleVerificationSuccess}
          onCancel={handleVerificationCancel}
        />
      )}

      {/* Legacy/Simulated Overlay (Optional - kept if sessionId is missing or for old demo flow) */}
      {showBiometricUnlock && !sessionId && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="w-full max-w-sm">
            {biometricMode === 'fingerprint' ? (
              // Fingerprint Animation
              <div className="bg-card rounded-2xl p-12 shadow-2xl border border-border text-center">
                <h2 className="text-2xl font-bold mb-8">Biometric Unlock</h2>
                <div className="flex justify-center mb-8">
                  <div className="relative w-32 h-32">
                    <Fingerprint
                      size={96}
                      className={`text-blue-500 mx-auto transition-all duration-700 ${unlockedBiometric ? 'scale-110 text-emerald-500' : 'scale-100 animate-pulse'
                        }`}
                    />
                    {unlockedBiometric && (
                      <div className="absolute inset-0 animate-ping opacity-75 rounded-full border-4 border-emerald-500"></div>
                    )}
                  </div>
                </div>
                <p className="text-muted-foreground mb-6">
                  {unlockedBiometric ? 'Fingerprint Verified!' : 'Place Your Finger on Reader'}
                </p>
                <button
                  onClick={handleBiometricUnlock}
                  disabled={unlockedBiometric}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-emerald-600 disabled:hover:bg-emerald-600 text-white rounded-lg font-medium transition-all"
                >
                  {unlockedBiometric ? '✓ Verified' : 'Authenticate'}
                </button>
              </div>
            ) : (
              // Face Liveness Mode
              <div className="bg-card rounded-2xl p-12 shadow-2xl border border-border text-center">
                <h2 className="text-2xl font-bold mb-8">Face Liveness Verification</h2>
                <div className="flex justify-center mb-8">
                  <div className="relative w-40 h-40 border-4 border-blue-500 rounded-full flex items-center justify-center bg-muted/30">
                    <Eye
                      size={64}
                      className={`text-blue-500 transition-all duration-700 ${unlockedBiometric ? 'scale-110 text-emerald-500' : 'scale-100 animate-pulse'
                        }`}
                    />
                    <div className="absolute inset-0 border-4 border-blue-500 rounded-full animate-spin opacity-20"></div>
                  </div>
                </div>
                <p className="text-muted-foreground mb-2">{facePrompt}</p>
                <p className="text-xs text-muted-foreground mb-6">For guest devices without biometric readers</p>
                <button
                  onClick={handleBiometricUnlock}
                  disabled={unlockedBiometric}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-emerald-600 disabled:hover:bg-emerald-600 text-white rounded-lg font-medium transition-all"
                >
                  {unlockedBiometric ? '✓ Verified' : 'Verify Face'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
