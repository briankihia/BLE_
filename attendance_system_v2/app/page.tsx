'use client';

import { useState } from 'react';
import StudentAttendance from '@/components/StudentAttendance';
import LecturerSession from '@/components/LecturerSession';
import HistoryView from '@/components/HistoryView';
import ProfileView from '@/components/ProfileView';
import Navigation from '@/components/Navigation';
import { useAuth } from '@/context/AuthContext';
import ProtectedRoute from '@/components/ProtectedRoute';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function Page() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'home' | 'history' | 'profile'>('home');

  useEffect(() => {
    if (!isLoading && !user) {
      router.push('/login');
    }
  }, [user, isLoading, router]);

  if (isLoading) {
    return <div className="flex items-center justify-center min-h-screen">Loading...</div>;
  }

  if (!user) {
    return null;
  }

  const userRole = user.role === 'admin' ? 'lecturer' : user.role; // Default admin to lecturer view for now or handle separately

  return (
    <ProtectedRoute>
      <div>
        {/* Content based on active tab */}
        {activeTab === 'home' &&
          (userRole === 'student' ? <StudentAttendance /> : <LecturerSession />)}
        {activeTab === 'history' && <HistoryView userRole={userRole} onTabChange={setActiveTab} />}
        {activeTab === 'profile' && <ProfileView userRole={userRole} />}

        {/* Navigation */}
        <Navigation
          activeTab={activeTab}
          onTabChange={setActiveTab}
          userRole={userRole}
        />
      </div>
    </ProtectedRoute>
  );
}
