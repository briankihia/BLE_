import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { apiRequest, endpoints } from '@/lib/api';
import { toast } from 'sonner';
import { useTerminology } from '@/hooks/use-terminology';

interface Student {
    student_id: number;
    username: string;
    first_name?: string;
    last_name?: string;
    verified_at?: string;
}

interface StatsData {
    scanned_pending: Student[];
    fully_verified: Student[];
}

interface StatsDashboardProps {
    sessionId: number;
}

export default function StatsDashboard({ sessionId }: StatsDashboardProps) {
    const terms = useTerminology();
    const [stats, setStats] = useState<StatsData>({ scanned_pending: [], fully_verified: [] });
    const [loading, setLoading] = useState(true);

    const fetchStats = async () => {
        try {
            const data = await apiRequest<StatsData>(endpoints.getStats(sessionId));
            setStats(data);
        } catch (error) {
            console.error('Failed to fetch stats:', error);
            // toast.error('Failed to update stats'); // Optional: could be too noisy if polling
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchStats();
        const interval = setInterval(fetchStats, 5000); // Poll every 5 seconds
        return () => clearInterval(interval);
    }, [sessionId]);

    const totalScanned = stats.scanned_pending.length + stats.fully_verified.length;
    const totalVerified = stats.fully_verified.length;

    // Combine lists for the feed, with Verified on top if desired, or chronological.
    // Let's just merge and sort by latest action if we had timestamps, 
    // but for now let's just show Pending then Verified or vice versa.
    // Actually, usually users want to see who just scanned. 
    // Let's concatenate them.
    const allStudents = [
        ...stats.scanned_pending.map(s => ({ ...s, status: 'pending' as const })),
        ...stats.fully_verified.map(s => ({ ...s, status: 'verified' as const }))
    ];

    return (
        <div className="w-full flex flex-col md:h-full min-h-[500px] md:min-h-0">
            <div className="grid grid-cols-2 gap-4 p-4 bg-background border-b">
                <Card>
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium">Total Scanned</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{totalScanned}</div>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium">Verified</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold text-green-600 dark:text-green-400">{totalVerified}</div>
                    </CardContent>
                </Card>
            </div>

            <div className="flex-1 overflow-hidden p-4 min-h-[350px] flex flex-col">
                <h3 className="text-lg font-semibold mb-2">Live Feed</h3>
                <ScrollArea className="h-[280px] md:flex-1">
                    <div className="space-y-2">
                        {allStudents.length === 0 ? (
                            <p className="text-muted-foreground text-center py-4">{terms.waitingForScans}</p>
                        ) : (
                            allStudents.map((student, idx) => (
                                <div key={`${student.student_id}-${idx}`} className="flex items-center justify-between p-3 border rounded-lg">
                                    <div className="flex flex-col">
                                        <span className="font-medium">
                                            {student.first_name && student.last_name
                                                ? `${student.first_name} ${student.last_name}`
                                                : student.username || `${terms.attendee} #${student.student_id}`}
                                        </span>
                                        <span className="text-xs text-muted-foreground">{terms.profileIdLabel}: {student.student_id}</span>
                                    </div>
                                    <Badge variant={student.status === 'verified' ? 'default' : 'secondary'}
                                        className={student.status === 'verified' ? 'bg-green-600 hover:bg-green-700' : 'bg-yellow-500 hover:bg-yellow-600 text-white'}>
                                        {student.status === 'verified' ? 'Verified' : 'Pending Bio'}
                                    </Badge>
                                </div>
                            ))
                        )}
                    </div>
                </ScrollArea>
            </div>
        </div>
    );
}
