import React, { useState, useEffect } from 'react';
import { User, Mail, Phone, LogOut, Settings, Camera, Fingerprint, CheckCircle, KeyRound, CloudUpload, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { apiRequest, endpoints } from '@/lib/api';
import FaceRegistration from './FaceRegistration';
import OfflinePinModal from './OfflinePinModal';
import { useTerminology } from '@/hooks/use-terminology';
import { hasOfflineVault, getOfflineUserMetadata } from '@/lib/offlineAuth';
import { syncOfflineData } from '@/lib/offlineSync';
import { getOfflineAttendanceRecords, getOfflineSessions } from '@/lib/offlineBLE';
import { toast } from 'sonner';

interface ProfileData {
  name: string;
  id: string;
  email: string;
  phone: string;
  department: string;
  role: 'student' | 'lecturer' | 'admin';
  avatar?: string;
}

export default function ProfileView({ userRole }: { userRole: 'student' | 'lecturer' | 'admin' }) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [isFaceRegOpen, setIsFaceRegOpen] = useState(false);
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [hasPinConfigured, setHasPinConfigured] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  const [biometricStatus, setBiometricStatus] = useState({
    has_face_registered: false,
    has_fingerprint_registered: false
  });
  const [isLoadingStatus, setIsLoadingStatus] = useState(false);

  useEffect(() => {
    const fetchStatus = async () => {
      // Check offline vault status
      const meta = await getOfflineUserMetadata();
      setHasPinConfigured(!!meta?.hasPin);

      // Check pending offline items
      const recs = await getOfflineAttendanceRecords();
      const sessions = await getOfflineSessions();
      const unsynced = recs.filter(r => !r.synced).length + sessions.filter(s => !s.synced).length;
      setPendingSyncCount(unsynced);

      if (userRole !== 'student') return;

      setIsLoadingStatus(true);
      try {
        const status = await apiRequest<{ has_face_registered: boolean, has_fingerprint_registered: boolean }>(endpoints.biometricStatus);
        setBiometricStatus(status);
      } catch (error) {
        console.warn('Online biometric status unavailable (offline mode):', error);
      } finally {
        setIsLoadingStatus(false);
      }
    };

    fetchStatus();
  }, [userRole]);

  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      const res = await syncOfflineData();
      if (res.success) {
        toast.success(`Synced ${res.syncedSessions} session(s) & ${res.syncedRecords} attendance record(s) to cloud.`);
        setPendingSyncCount(0);
      } else {
        toast.error(res.errors[0] || 'Sync failed. Will retry automatically.');
      }
    } catch (e: any) {
      toast.error('Sync failed: ' + e.message);
    } finally {
      setIsSyncing(false);
    }
  };

  if (!user) {
    return <div>Loading profile...</div>;
  }

  const terms = useTerminology();

  const getRoleId = () => {
    if (user.profile_data?.student_id) return user.profile_data.student_id;
    if (user.profile_data?.employee_id) return user.profile_data.employee_id;
    const prefix = user.tenant_type === 'ENTERPRISE' ? 'EMP' : 'STU';
    return `${prefix}-${user.id}`;
  };

  const profileData = {
    name: `${user.first_name} ${user.last_name}`,
    id: getRoleId(),
    email: user.email,
    phone: '+254 712 345 678',
    department: user.profile_data?.department || 'General Department',
    field2: user.profile_data?.major || user.profile_data?.job_title || 'General Member',
    role: user.role,
  };

  return (
    <div className="w-full max-w-md mx-auto min-h-[calc(100dvh-80px)] pb-[calc(6rem+env(safe-area-inset-bottom,0px))] text-[#F2F3EF]">
      {/* Profile Header */}
      <div className="pt-8 pb-6 px-6 text-center border-b border-[#1C1F25]">
        <div className="w-[66px] h-[66px] rounded-full mx-auto mb-3.5 bg-[#191C22] border border-[#24272E] flex items-center justify-center shadow-inner">
          <svg className="w-7 h-7 text-[#8A8F99]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6" />
          </svg>
        </div>
        <div className="font-display font-semibold text-[18px] text-[#F2F3EF] tracking-tight">{profileData.name}</div>
        <div className="font-mono text-[11.5px] text-[#4B505A] mt-1 tracking-wider uppercase">
          {profileData.id} {user.tenant_name ? `· ${user.tenant_name}` : '· JKUAT'}
        </div>
        <div className="inline-block mt-3.5 bg-[#2B3163] text-[#AEB8FF] font-medium text-[11px] px-3.5 py-1 rounded-full border border-[#34397A] tracking-wide">
          {profileData.role === 'student' ? terms.attendee : profileData.role === 'lecturer' ? terms.facilitator : 'Admin'}
        </div>
      </div>

      {/* Enrollment & Security Section */}
      <div className="p-5 space-y-3">
        <div className="font-mono text-[10px] text-[#4B505A] uppercase tracking-wider px-1">Security & Pass Credentials</div>

        {/* Offline PIN Card (Method B) */}
        <div className="bg-[#131519] border border-[#1C1F25] rounded-[14px] p-4 flex items-center gap-3.5 shadow-sm">
          <div className={`w-[38px] h-[38px] rounded-[10px] flex-shrink-0 flex items-center justify-center ${
            hasPinConfigured 
              ? 'bg-[#173F38] text-[#3ED6B8]' 
              : 'bg-[#191C22] border border-[#24272E] text-[#8A8F99]'
          }`}>
            <KeyRound className="w-[18px] h-[18px]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[13.5px] font-medium text-[#F2F3EF]">Offline PIN (Method B)</div>
            <div className="text-[11.5px] text-[#4B505A] truncate">Salted PBKDF2 Vault Pass</div>
          </div>
          <button
            onClick={() => setIsPinModalOpen(true)}
            className={`text-[12px] font-medium px-3.5 py-1.5 rounded-lg transition-colors ${
              hasPinConfigured
                ? 'text-[#3ED6B8] bg-[#173F38]/40 border border-[#3ED6B8]/30 hover:bg-[#173F38]'
                : 'text-[#5B6EF5] bg-[#2B3163] hover:bg-[#34397A] border border-[#34397A]'
            }`}
          >
            {hasPinConfigured ? 'Change' : 'Set PIN'}
          </button>
        </div>

        {/* Offline Data Sync Card */}
        {pendingSyncCount > 0 && (
          <div className="bg-[#191C22] border border-[#3ED6B8]/30 rounded-[14px] p-4 flex items-center gap-3.5 shadow-sm">
            <div className="w-[38px] h-[38px] rounded-[10px] flex-shrink-0 flex items-center justify-center bg-[#173F38] text-[#3ED6B8]">
              <CloudUpload className="w-[18px] h-[18px]" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[13.5px] font-medium text-[#F2F3EF]">Offline Data Sync</div>
              <div className="text-[11.5px] text-[#3ED6B8] truncate">{pendingSyncCount} record(s) queued for sync</div>
            </div>
            <button
              onClick={handleManualSync}
              disabled={isSyncing}
              className="text-[12px] font-medium text-black bg-[#3ED6B8] hover:bg-[#3ED6B8]/90 px-3.5 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
            >
              {isSyncing && <RefreshCw size={12} className="animate-spin" />}
              <span>{isSyncing ? 'Syncing' : 'Sync Now'}</span>
            </button>
          </div>
        )}

        {/* Face Recognition Card */}
        <div className="bg-[#131519] border border-[#1C1F25] rounded-[14px] p-4 flex items-center gap-3.5 shadow-sm">
          <div className={`w-[38px] h-[38px] rounded-[10px] flex-shrink-0 flex items-center justify-center ${
            biometricStatus.has_face_registered 
              ? 'bg-[#173F38] text-[#3ED6B8]' 
              : 'bg-[#191C22] border border-[#24272E] text-[#8A8F99]'
          }`}>
            <Camera className="w-[18px] h-[18px]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[13.5px] font-medium text-[#F2F3EF]">Face Recognition</div>
            <div className="text-[11.5px] text-[#4B505A] truncate">Encrypted Digital Pass</div>
          </div>
          {biometricStatus.has_face_registered ? (
            <div className="font-mono text-[10px] text-[#3ED6B8] tracking-wider font-semibold">ENROLLED</div>
          ) : (
            <button
              onClick={() => setIsFaceRegOpen(true)}
              disabled={isLoadingStatus}
              className="text-[12px] font-medium text-[#5B6EF5] bg-[#2B3163] hover:bg-[#34397A] border border-[#34397A] px-3.5 py-1.5 rounded-lg transition-colors"
            >
              {isLoadingStatus ? '...' : 'Set up'}
            </button>
          )}
        </div>

        {/* Fingerprint Card */}
        <div className="bg-[#131519] border border-[#1C1F25] rounded-[14px] p-4 flex items-center gap-3.5 shadow-sm">
          <div className={`w-[38px] h-[38px] rounded-[10px] flex-shrink-0 flex items-center justify-center ${
            biometricStatus.has_fingerprint_registered 
              ? 'bg-[#173F38] text-[#3ED6B8]' 
              : 'bg-[#191C22] border border-[#24272E] text-[#8A8F99]'
          }`}>
            <Fingerprint className="w-[18px] h-[18px]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[13.5px] font-medium text-[#F2F3EF]">Touch / Fingerprint</div>
            <div className="text-[11.5px] text-[#4B505A] truncate">Device Security Passkey</div>
          </div>
          {biometricStatus.has_fingerprint_registered ? (
            <div className="font-mono text-[10px] text-[#3ED6B8] tracking-wider font-semibold">ENROLLED</div>
          ) : (
            <button
              onClick={() => router.push('/register-biometrics')}
              disabled={isLoadingStatus}
              className="text-[12px] font-medium text-[#5B6EF5] bg-[#2B3163] hover:bg-[#34397A] border border-[#34397A] px-3.5 py-1.5 rounded-lg transition-colors"
            >
              {isLoadingStatus ? '...' : 'Set up'}
            </button>
          )}
        </div>

        {/* Academic Details */}
        <div className="pt-3">
          <div className="font-mono text-[10px] text-[#4B505A] uppercase tracking-wider px-1 mb-2">Academic Profile</div>
          <div className="bg-[#131519] border border-[#1C1F25] rounded-[14px] p-4 space-y-3">
            <div className="flex justify-between items-center text-xs">
              <span className="text-[#8A8F99]">{terms.field1Label}</span>
              <span className="font-medium text-[#F2F3EF]">{profileData.department}</span>
            </div>
            <div className="border-t border-[#1C1F25] pt-2.5 flex justify-between items-center text-xs">
              <span className="text-[#8A8F99]">{terms.field2Label}</span>
              <span className="font-medium text-[#F2F3EF]">{profileData.field2}</span>
            </div>
            <div className="border-t border-[#1C1F25] pt-2.5 flex justify-between items-center text-xs">
              <span className="text-[#8A8F99]">Email</span>
              <span className="font-medium text-[#F2F3EF] truncate max-w-[180px]">{profileData.email}</span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="pt-4 space-y-2.5">
          <button
            onClick={() => router.push('/privacy')}
            className="w-full py-3 bg-[#131519] hover:bg-[#191C22] border border-[#1C1F25] text-[#8A8F99] hover:text-[#F2F3EF] rounded-xl text-xs font-medium transition-colors flex items-center justify-center gap-2"
          >
            <Settings size={15} />
            Privacy Policy & Data Rights
          </button>
          <button
            onClick={logout}
            className="w-full py-3 bg-[#E5484D]/10 hover:bg-[#E5484D]/20 text-[#E5484D] border border-[#E5484D]/25 rounded-xl text-xs font-medium transition-colors flex items-center justify-center gap-2"
          >
            <LogOut size={15} />
            Logout
          </button>
        </div>
      </div>

      {/* Face Registration Modal */}
      <FaceRegistration
        isOpen={isFaceRegOpen}
        onClose={() => setIsFaceRegOpen(false)}
        onSuccess={() => {
          setBiometricStatus(prev => ({ ...prev, has_face_registered: true }));
        }}
      />

      {/* Offline PIN Setup Modal */}
      <OfflinePinModal
        isOpen={isPinModalOpen}
        onClose={() => setIsPinModalOpen(false)}
        onSuccess={() => {
          setHasPinConfigured(true);
        }}
      />
    </div>
  );
}
