import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { apiRequest, endpoints } from '@/lib/api';
import { toast } from 'sonner';
import { useTerminology } from '@/hooks/use-terminology';

interface Student {
    student_id: number;
    student_id_code?: string;
    username: string;
    first_name?: string;
    last_name?: string;
    verified_at?: string;
    status?: 'pending' | 'verified' | 'absent';
}

interface StatsData {
    total_enrolled?: number;
    scanned_pending: Student[];
    fully_verified: Student[];
    absent?: Student[];
}

interface StatsDashboardProps {
    sessionId: number;
}

export default function StatsDashboard({ sessionId }: StatsDashboardProps) {
    const terms = useTerminology();
    const [stats, setStats] = useState<StatsData>({ scanned_pending: [], fully_verified: [], absent: [] });
    const [loading, setLoading] = useState(true);
    const [activeFilter, setActiveFilter] = useState<'all' | 'verified' | 'pending' | 'absent'>('all');

    const fetchStats = async () => {
        try {
            const data = await apiRequest<StatsData>(endpoints.getStats(sessionId));
            setStats({
                total_enrolled: data.total_enrolled ?? (data.scanned_pending.length + data.fully_verified.length + (data.absent?.length || 0)),
                scanned_pending: data.scanned_pending || [],
                fully_verified: data.fully_verified || [],
                absent: data.absent || []
            });
        } catch (error) {
            console.error('Failed to fetch stats:', error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchStats();
        const interval = setInterval(fetchStats, 4000);
        return () => clearInterval(interval);
    }, [sessionId]);

    const totalEnrolled = stats.total_enrolled ?? (stats.scanned_pending.length + stats.fully_verified.length + (stats.absent?.length || 0));
    const totalVerified = stats.fully_verified.length;
    const totalPending = stats.scanned_pending.length;
    const totalAbsent = stats.absent?.length || 0;

    const allStudents: Student[] = [
        ...stats.fully_verified.map(s => ({ ...s, status: 'verified' as const })),
        ...stats.scanned_pending.map(s => ({ ...s, status: 'pending' as const })),
        ...(stats.absent || []).map(s => ({ ...s, status: 'absent' as const }))
    ];

    const filteredStudents = allStudents.filter(s => {
        if (activeFilter === 'all') return true;
        return s.status === activeFilter;
    });

    return (
        <div className="w-full flex flex-col md:h-full min-h-[500px] md:min-h-0">
            {/* KPI Cards Header */}
            <div className="grid grid-cols-4 gap-2 sm:gap-3 p-3 sm:p-4 bg-background border-b">
                <Card className="p-2 sm:p-3">
                    <div className="text-[10px] sm:text-xs font-mono text-muted-foreground uppercase">ENROLLED</div>
                    <div className="text-lg sm:text-2xl font-bold font-display">{totalEnrolled}</div>
                </Card>
                <Card className="p-2 sm:p-3 border-emerald-500/30 bg-emerald-500/5">
                    <div className="text-[10px] sm:text-xs font-mono text-emerald-600 dark:text-emerald-400 uppercase">PRESENT</div>
                    <div className="text-lg sm:text-2xl font-bold font-display text-emerald-600 dark:text-emerald-400">{totalVerified}</div>
                </Card>
                <Card className="p-2 sm:p-3 border-amber-500/30 bg-amber-500/5">
                    <div className="text-[10px] sm:text-xs font-mono text-amber-600 dark:text-amber-400 uppercase">PENDING</div>
                    <div className="text-lg sm:text-2xl font-bold font-display text-amber-600 dark:text-amber-400">{totalPending}</div>
                </Card>
                <Card className="p-2 sm:p-3 border-red-500/30 bg-red-500/5">
                    <div className="text-[10px] sm:text-xs font-mono text-red-600 dark:text-red-400 uppercase">ABSENT</div>
                    <div className="text-lg sm:text-2xl font-bold font-display text-red-600 dark:text-red-400">{totalAbsent}</div>
                </Card>
            </div>

            {/* Live Feed Header & Filters */}
            <div className="flex-1 overflow-hidden p-3 sm:p-4 min-h-[350px] flex flex-col">
                <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm sm:text-base font-semibold font-display">Live Class Roster Feed</h3>
                    <div className="flex items-center gap-1 bg-muted p-0.5 rounded-lg text-xs">
                        {(['all', 'verified', 'pending', 'absent'] as const).map(f => (
                            <button
                                key={f}
                                onClick={() => setActiveFilter(f)}
                                className={`px-2 py-1 rounded capitalize font-medium transition-all text-xs ${
                                    activeFilter === f
                                        ? 'bg-card text-foreground shadow-sm'
                                        : 'text-muted-foreground hover:text-foreground'
                                }`}
                            >
                                {f}
                            </button>
                        ))}
                    </div>
                </div>

                <ScrollArea className="h-[280px] md:flex-1">
                    <div className="space-y-2 pr-2">
                        {filteredStudents.length === 0 ? (
                            <p className="text-muted-foreground text-center py-8 text-xs sm:text-sm">
                                No students found in this category.
                            </p>
                        ) : (
                            filteredStudents.map((student, idx) => {
                                const displayName = student.first_name && student.last_name
                                    ? `${student.first_name} ${student.last_name}`
                                    : student.username || `${terms.attendee} #${student.student_id}`;
                                const regCode = student.student_id_code || student.username;

                                return (
                                    <div
                                        key={`${student.student_id}-${idx}`}
                                        className="flex items-center justify-between p-2.5 sm:p-3 border rounded-lg bg-card hover:bg-muted/30 transition-all text-xs sm:text-sm"
                                    >
                                        <div className="flex flex-col">
                                            <span className="font-semibold">{displayName}</span>
                                            <span className="text-xs font-mono text-muted-foreground">{regCode}</span>
                                        </div>
                                        {student.status === 'verified' && (
                                            <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs">
                                                Present
                                            </Badge>
                                        )}
                                        {student.status === 'pending' && (
                                            <Badge className="bg-amber-500 hover:bg-amber-600 text-white text-xs">
                                                Pending Bio
                                            </Badge>
                                        )}
                                        {student.status === 'absent' && (
                                            <Badge variant="outline" className="text-red-500 border-red-500/40 bg-red-500/10 text-xs">
                                                Absent
                                            </Badge>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>
                </ScrollArea>
            </div>
        </div>
    );
}
