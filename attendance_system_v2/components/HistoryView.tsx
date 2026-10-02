'use client';

import { useState, useEffect } from 'react';
import { CalendarDays, Clock, MapPin, Users, ChevronRight, ArrowLeft, Download, CheckCircle2, XCircle } from 'lucide-react';
import { apiRequest, endpoints, getBaseUrl } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { toast } from 'sonner';

// Types matches backend serializers
interface AttendanceRecord {
  id: number;
  student: number;
  student_username: string;
  lecturer_scanned: boolean;
  biometric_verified: boolean;
  status: string;
  timestamp: string;
  last_seen_at?: string;
}

interface LectureSession {
  id: number;
  course_code: string;
  course_name?: string;
  venue: string;
  start_time: string;
  end_time?: string;
  is_active: boolean;
  // Computed on frontend or if backend adds it later
  student_count?: number;
}

interface AbsentStudent {
  id: number;
  student_id: string;
  username: string;
  first_name?: string;
  last_name?: string;
  status: string;
}

interface LectureSessionDetail extends LectureSession {
  attendance_records: AttendanceRecord[];
  absent_students?: AbsentStudent[];
}

interface StudentAttendanceHistory {
  id: number;
  session: number;
  course_code: string;
  course_name?: string;
  venue: string;
  lecturer_name: string;
  start_time: string;
  lecturer_scanned: boolean;
  biometric_verified: boolean;
  status: string;
  total_duration: number;
  timestamp: string;
  verification_method: string;
  last_seen_at?: string;
}

export default function HistoryView({ 
  userRole, 
  onTabChange 
}: { 
  userRole: 'student' | 'lecturer';
  onTabChange?: (tab: 'home' | 'history' | 'profile') => void;
}) {
  const [sessions, setSessions] = useState<LectureSession[]>([]);
  const [studentHistory, setStudentHistory] = useState<StudentAttendanceHistory[]>([]);
  const [selectedSession, setSelectedSession] = useState<LectureSessionDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<'list' | 'detail'>('list');
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  // Fetch History List
  useEffect(() => {
    if (view === 'list') {
      fetchSessions();
    }
  }, [userRole, view]);

  const fetchSessions = async () => {
    setLoading(true);
    try {
      if (userRole === 'lecturer') {
        const data = await apiRequest<LectureSession[]>(endpoints.lecturerSessions);
        setSessions(data);
      } else {
        const data = await apiRequest<StudentAttendanceHistory[]>(endpoints.studentHistory);
        setStudentHistory(data);
      }
    } catch (error) {
      console.error("Failed to fetch history", error);
      toast.error("Failed to load history details");
    } finally {
      setLoading(false);
    }
  };

  const handleContinueSession = (session: LectureSession) => {
    localStorage.setItem('active_session_id', session.id.toString());
    localStorage.setItem('active_session_course', session.course_code);
    localStorage.setItem('active_session_venue', session.venue);
    toast.success(`Resuming session for ${session.course_code}`);
    if (onTabChange) {
      onTabChange('home');
    }
  };

  const handleEndSessionInHistory = async (sessionId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Are you sure you want to end this session?')) return;

    setLoading(true);
    try {
      await apiRequest(endpoints.endSession, {
        method: 'POST',
        body: JSON.stringify({ session_id: sessionId }),
      });
      toast.success('Session ended.');
      
      const localActiveId = localStorage.getItem('active_session_id');
      if (localActiveId === sessionId.toString()) {
        localStorage.removeItem('active_session_id');
        localStorage.removeItem('active_session_course');
        localStorage.removeItem('active_session_venue');
      }
      
      fetchSessions();
    } catch (error: any) {
      toast.error('Failed to end session: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSessionClick = async (sessionId: number) => {
    setLoading(true);
    try {
      const data = await apiRequest<LectureSessionDetail>(endpoints.lecturerSessionDetails(sessionId));
      setSelectedSession(data);
      setView('detail');
    } catch (error: any) {
      toast.error('Failed to load session details');
    } finally {
      setLoading(false);
    }
  };

  const handleBack = () => {
    setSelectedSession(null);
    setView('list');
  };

  const handleDownloadPDF = async () => {
    if (!selectedSession) return;
    setDownloadingPdf(true);
    const toastId = toast.loading("Generating PDF Report...");
    
    try {
      const baseUrl = await getBaseUrl();
      const url = `${baseUrl}${endpoints.exportPDF(selectedSession.id)}?token=${localStorage.getItem('auth_token')}`;

      // Setting window.location.href starts the download in the browser natively 
      // without leaving the current page because the backend returns an attachment content-disposition header.
      window.location.href = url;
      
      toast.success("PDF Attendance report download started!", { id: toastId });
    } catch (error: any) {
      console.error("PDF Download error", error);
      toast.error(error.message || "Failed to download PDF report", { id: toastId });
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (view === 'detail' && selectedSession) {
    return (
      <div className="min-h-screen bg-background text-foreground p-4 pb-[calc(6rem+env(safe-area-inset-bottom,0px))]">
        {/* Header */}
        <div className="mb-6">
          <Button variant="ghost" className="pl-0 hover:bg-transparent hover:text-primary mb-2" onClick={handleBack}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to History
          </Button>
          <div className="flex justify-between items-start">
            <div>
              <h1 className="text-2xl font-bold">{selectedSession.course_code}</h1>
              <p className="text-muted-foreground text-sm">{selectedSession.course_name || 'No Course Name'}</p>
            </div>
            <Button variant="outline" size="sm" onClick={handleDownloadPDF} disabled={downloadingPdf}>
              {downloadingPdf ? (
                <span className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin mr-2"></span>
              ) : (
                <Download className="mr-2 h-4 w-4" />
              )}
              {downloadingPdf ? "Generating..." : "Export PDF"}
            </Button>
          </div>
        </div>

        {/* Session Info Card */}
        <div className="bg-card rounded-xl p-4 border border-border mb-6 grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs text-muted-foreground uppercase">Date & Time</p>
            <p className="font-medium text-sm flex items-center gap-2 mt-1">
              <CalendarDays size={14} />
              {new Date(selectedSession.start_time).toLocaleDateString()}
            </p>
            <p className="font-medium text-sm flex items-center gap-2 mt-1 pl-6 text-muted-foreground">
              <Clock size={14} />
              {new Date(selectedSession.start_time).toLocaleTimeString()}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground uppercase">Venue</p>
            <p className="font-medium text-sm flex items-center gap-2 mt-1">
              <MapPin size={14} />
              {selectedSession.venue}
            </p>
          </div>
        </div>

        {/* Attendance List */}
        <div>
          <h2 className="font-bold mb-4 flex items-center justify-between">
            <span>Class Attendance Breakdown</span>
            <div className="flex gap-2">
              <span className="text-xs bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 px-2 py-0.5 rounded-full font-medium">
                Present: {selectedSession.attendance_records.filter(r => r.biometric_verified).length}
              </span>
              {(selectedSession.absent_students?.length || 0) > 0 && (
                <span className="text-xs bg-red-500/10 text-red-500 border border-red-500/20 px-2 py-0.5 rounded-full font-medium">
                  Absent: {selectedSession.absent_students?.length}
                </span>
              )}
            </div>
          </h2>

          <div className="space-y-2">
            {selectedSession.attendance_records.length === 0 && (!selectedSession.absent_students || selectedSession.absent_students.length === 0) ? (
              <div className="text-center py-8 text-muted-foreground border border-dashed rounded-xl">
                No records found for this session.
              </div>
            ) : (
              <>
                {/* Present & Checked In Records */}
                {selectedSession.attendance_records.map((record) => (
                  <div key={`rec-${record.id}`} className="bg-card p-3 rounded-lg border border-border flex items-center justify-between animate-in fade-in duration-300">
                    <div>
                      <p className="font-medium">{record.student_username}</p>
                      <p className="text-xs text-muted-foreground flex flex-col gap-0.5 mt-1 font-medium">
                        <span className="flex items-center gap-1">Check-in: {new Date(record.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        <span className="flex items-center gap-1">Check-out: {record.last_seen_at ? new Date(record.last_seen_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Ongoing'}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {record.status === 'Completed' ? (
                        <span className="flex items-center gap-1 text-xs font-bold text-emerald-500 bg-emerald-500/10 px-2.5 py-1.5 rounded-full border border-emerald-500/20">
                          <CheckCircle2 size={12} />
                          Completed
                        </span>
                      ) : record.status === 'Left Early' ? (
                        <span className="flex items-center gap-1 text-xs font-bold text-red-500 bg-red-500/10 px-2.5 py-1.5 rounded-full border border-red-500/20">
                          <XCircle size={12} />
                          Left Early
                        </span>
                      ) : record.biometric_verified ? (
                        <span className="flex items-center gap-1 text-xs font-bold text-emerald-500 bg-emerald-500/10 px-2.5 py-1.5 rounded-full border border-emerald-500/20">
                          <CheckCircle2 size={12} />
                          Verified
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-xs font-bold text-yellow-500 bg-yellow-500/10 px-2.5 py-1.5 rounded-full border border-yellow-500/20">
                          <Clock size={12} />
                          Pending Bio
                        </span>
                      )}
                    </div>
                  </div>
                ))}

                {/* Absent Students */}
                {(selectedSession.absent_students || []).map((student) => {
                  const displayName = student.first_name && student.last_name
                    ? `${student.first_name} ${student.last_name}`
                    : student.username;
                  return (
                    <div key={`abs-${student.id}`} className="bg-card/50 p-3 rounded-lg border border-border/50 flex items-center justify-between text-xs sm:text-sm">
                      <div>
                        <p className="font-medium text-muted-foreground">{displayName}</p>
                        <p className="text-xs font-mono text-muted-foreground/70">{student.student_id || student.username}</p>
                      </div>
                      <div>
                        <span className="flex items-center gap-1 text-xs font-bold text-red-500 bg-red-500/10 px-2.5 py-1.5 rounded-full border border-red-500/20">
                          <XCircle size={12} />
                          Absent
                        </span>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md mx-auto min-h-[calc(100dvh-80px)] pb-[calc(6rem+env(safe-area-inset-bottom,0px))] px-5 pt-6 text-[#F2F3EF]">
      {/* List View Header */}
      <div className="mb-6">
        <h1 className="font-display font-semibold text-2xl tracking-tight text-[#F2F3EF]">Attendance History</h1>
        <p className="font-mono text-[10.5px] text-[#4B505A] tracking-wider uppercase mt-1">
          {userRole === 'student' ? 'YOUR VERIFIED TIMELINE' : 'MANAGED SESSIONS'}
        </p>
      </div>

      {loading && sessions.length === 0 && studentHistory.length === 0 ? (
        <div className="flex justify-center py-16 text-[#8A8F99] font-mono text-xs">Loading records...</div>
      ) : (
        <div>
          {userRole === 'student' ? (
            <div className="space-y-3">
              {studentHistory.length === 0 ? (
                <div className="text-center py-12 text-[#8A8F99] bg-[#131519] rounded-[14px] border border-dashed border-[#1C1F25]">
                  <p className="font-display font-medium text-base mb-1 text-[#F2F3EF]">No Attendance Records Yet</p>
                  <p className="text-xs text-[#4B505A] max-w-[220px] mx-auto">Your attended sessions will appear here automatically.</p>
                </div>
              ) : (
                studentHistory.map((record) => (
                  <div
                    key={record.id}
                    className="bg-[#131519] rounded-[14px] p-4 border border-[#1C1F25] hover:border-[#24272E] transition-all shadow-sm space-y-3"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="font-display font-semibold text-[16px] text-[#F2F3EF]">{record.course_code}</h3>
                        <p className="text-xs text-[#8A8F99]">{record.course_name || 'Academic Lecture'}</p>
                        <p className="text-[11px] text-[#4B505A] mt-0.5">Lecturer: {record.lecturer_name}</p>
                      </div>
                      
                      <div className="flex flex-col items-end gap-1.5">
                        {record.biometric_verified ? (
                          <span className="font-mono text-[10px] font-semibold text-[#3ED6B8] bg-[#173F38] border border-[#3ED6B8]/30 px-2.5 py-0.5 rounded-md">
                            PRESENT
                          </span>
                        ) : record.lecturer_scanned ? (
                          <span className="font-mono text-[10px] font-semibold text-[#8A8F99] bg-[#191C22] border border-[#24272E] px-2.5 py-0.5 rounded-md">
                            PENDING BIO
                          </span>
                        ) : (
                          <span className="font-mono text-[10px] font-semibold text-[#E5484D] bg-[#E5484D]/10 border border-[#E5484D]/30 px-2.5 py-0.5 rounded-md">
                            ABSENT
                          </span>
                        )}
                        
                        {record.verification_method !== 'NONE' && (
                          <span className="text-[9px] text-[#4B505A] uppercase font-mono tracking-wider">
                            {record.verification_method}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono text-[#8A8F99] border-t border-[#1C1F25] pt-2.5">
                      <div className="flex items-center gap-1.5">
                        <CalendarDays size={12} className="text-[#4B505A]" />
                        {new Date(record.start_time).toLocaleDateString()}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock size={12} className="text-[#4B505A]" />
                        <span>{new Date(record.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <MapPin size={12} className="text-[#4B505A]" />
                        {record.venue}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {sessions.length === 0 ? (
                <div className="text-center py-12 text-[#8A8F99]">
                  <p className="text-xs font-mono">No past sessions found.</p>
                </div>
              ) : (
                sessions.map((session) => (
                  <div
                    key={session.id}
                    onClick={() => handleSessionClick(session.id)}
                    className="bg-[#131519] rounded-[14px] p-4 border border-[#1C1F25] hover:border-[#34397A] transition-all cursor-pointer flex justify-between items-center shadow-sm"
                  >
                    <div className="flex-1">
                      <div className="flex items-start justify-between mb-2">
                        <div>
                          <h3 className="font-display font-semibold text-[16px] text-[#F2F3EF]">{session.course_code}</h3>
                          {session.course_name && <p className="text-xs text-[#8A8F99]">{session.course_name}</p>}
                        </div>
                        {session.is_active && (
                          <span className="font-mono text-[9.5px] text-[#3ED6B8] bg-[#173F38] border border-[#3ED6B8]/30 px-2 py-0.5 rounded-full font-semibold">
                            LIVE
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-4 text-[11px] font-mono text-[#4B505A]">
                        <span>{new Date(session.start_time).toLocaleDateString()}</span>
                        <span>·</span>
                        <span>{session.venue}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 ml-3" onClick={(e) => e.stopPropagation()}>
                      {session.is_active ? (
                        <div className="flex gap-2">
                          <button
                            className="bg-[#2B3163] hover:bg-[#34397A] text-[#AEB8FF] border border-[#34397A] font-display font-medium text-xs px-3 py-1.5 rounded-lg transition-colors"
                            onClick={() => handleContinueSession(session)}
                          >
                            Resume
                          </button>
                          <button
                            className="bg-[#E5484D]/10 hover:bg-[#E5484D]/20 text-[#E5484D] border border-[#E5484D]/30 font-display font-medium text-xs px-3 py-1.5 rounded-lg transition-colors"
                            onClick={(e) => handleEndSessionInHistory(session.id, e)}
                          >
                            End
                          </button>
                        </div>
                      ) : (
                        <ChevronRight size={16} className="text-[#4B505A]" />
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
