'use client';

import React from 'react';

interface NavigationProps {
  activeTab: 'home' | 'history' | 'profile';
  onTabChange: (tab: 'home' | 'history' | 'profile') => void;
  userRole?: 'student' | 'lecturer';
}

export default function Navigation({
  activeTab,
  onTabChange,
}: NavigationProps) {
  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-[#0A0B0D]/95 backdrop-blur-md border-t border-[#1C1F25] z-50 pb-[env(safe-area-inset-bottom,0px)]">
      <div className="flex items-center justify-around max-w-md mx-auto py-2.5 px-3">
        {/* Home */}
        <button
          onClick={() => onTabChange('home')}
          className={`flex flex-col items-center justify-center gap-1 min-w-[60px] py-1 px-2 rounded-lg transition-colors active:scale-95 ${
            activeTab === 'home' ? 'text-[#5B6EF5]' : 'text-[#4B505A] hover:text-[#8A8F99]'
          }`}
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 11l9-8 9 8" />
            <path d="M5 10v10h14V10" />
          </svg>
          <span className="text-[10px] font-medium tracking-wide">Home</span>
        </button>

        {/* History */}
        <button
          onClick={() => onTabChange('history')}
          className={`flex flex-col items-center justify-center gap-1 min-w-[60px] py-1 px-2 rounded-lg transition-colors active:scale-95 ${
            activeTab === 'history' ? 'text-[#5B6EF5]' : 'text-[#4B505A] hover:text-[#8A8F99]'
          }`}
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 3" />
          </svg>
          <span className="text-[10px] font-medium tracking-wide">History</span>
        </button>

        {/* Profile */}
        <button
          onClick={() => onTabChange('profile')}
          className={`flex flex-col items-center justify-center gap-1 min-w-[60px] py-1 px-2 rounded-lg transition-colors active:scale-95 ${
            activeTab === 'profile' ? 'text-[#5B6EF5]' : 'text-[#4B505A] hover:text-[#8A8F99]'
          }`}
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6" />
          </svg>
          <span className="text-[10px] font-medium tracking-wide">Profile</span>
        </button>
      </div>
    </nav>
  );
}

