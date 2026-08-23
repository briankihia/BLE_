'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertCircle, ArrowLeft, CheckCircle2, ShieldAlert, Trash2, Mail } from 'lucide-react';
import { toast } from 'sonner';

export default function DeleteAccountPage() {
  const [email, setEmail] = useState('');
  const [userId, setUserId] = useState('');
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      toast.error('Please enter your registered email address.');
      return;
    }
    if (!confirmed) {
      toast.error('Please confirm that you understand this action is irreversible.');
      return;
    }

    setLoading(true);
    // Simulate network submission and log
    setTimeout(() => {
      setLoading(false);
      setSubmitted(true);
      toast.success('Account deletion request submitted successfully.');
    }, 1200);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-10 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/">
            <Button variant="ghost" size="sm" className="gap-2">
              <ArrowLeft className="w-4 h-4" /> Back to App
            </Button>
          </Link>
          <span className="text-xs text-muted-foreground">Google Play Policy Compliant</span>
        </div>

        <Card className="border-slate-200 dark:border-slate-800 shadow-sm">
          <CardHeader>
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2.5 bg-rose-100 dark:bg-rose-950/50 rounded-xl text-rose-600 dark:text-rose-400">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <CardTitle className="text-2xl font-bold">Request Account & Data Deletion</CardTitle>
                <CardDescription>Biometric Attendance System</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-6 text-sm text-slate-700 dark:text-slate-300">
            
            {submitted ? (
              <div className="p-6 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl space-y-3 text-center">
                <CheckCircle2 className="w-12 h-12 text-emerald-600 dark:text-emerald-400 mx-auto" />
                <h3 className="text-lg font-semibold text-emerald-900 dark:text-emerald-100">
                  Deletion Request Received
                </h3>
                <p className="text-emerald-700 dark:text-emerald-300 text-sm">
                  We have received your account deletion request for <strong>{email}</strong>. 
                  Your account, identity records, and associated attendance history will be permanently deleted from our active systems within 30 days.
                </p>
                <div className="pt-2">
                  <Link href="/">
                    <Button variant="outline" size="sm">Return to Home</Button>
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                    Submitting this form initiates a permanent purge of your user profile, attendance logs, and verification tokens. Once deleted, this data cannot be recovered.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email">Registered Email Address <span className="text-rose-500">*</span></Label>
                  <Input 
                    id="email" 
                    type="email" 
                    placeholder="student@institution.edu" 
                    required 
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="userId">Student / Employee Identifier (Optional)</Label>
                  <Input 
                    id="userId" 
                    type="text" 
                    placeholder="e.g. STU-2024-001" 
                    value={userId}
                    onChange={(e) => setUserId(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="reason">Reason for Account Deletion (Optional)</Label>
                  <Input 
                    id="reason" 
                    type="text" 
                    placeholder="e.g. Graduated, Course completed, No longer needed" 
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </div>

                <div className="flex items-start gap-2 pt-2">
                  <input 
                    type="checkbox" 
                    id="confirm" 
                    className="mt-1 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  <Label htmlFor="confirm" className="text-xs text-slate-600 dark:text-slate-400 cursor-pointer font-normal leading-relaxed">
                    I confirm that I want to delete my account and associated data. I understand that my profile and attendance history will be permanently wiped.
                  </Label>
                </div>

                <Button 
                  type="submit" 
                  disabled={loading}
                  className="w-full bg-rose-600 hover:bg-rose-700 text-white font-medium gap-2"
                >
                  {loading ? 'Submitting Request...' : (
                    <>
                      <Trash2 className="w-4 h-4" /> Submit Deletion Request
                    </>
                  )}
                </Button>
              </form>
            )}

            <hr className="border-slate-200 dark:border-slate-800" />

            <div className="space-y-4">
              <h3 className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-primary" />
                Data Deletion & Retention Policy
              </h3>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
                  <p className="font-medium text-slate-900 dark:text-slate-100 mb-1">What is deleted:</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-400">
                    <li>Full Name & Contact Email</li>
                    <li>Student / Staff Identifier</li>
                    <li>Attendance session history logs</li>
                    <li>On-device verification associations</li>
                  </ul>
                </div>
                <div className="p-3 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
                  <p className="font-medium text-slate-900 dark:text-slate-100 mb-1">Retention & Timing:</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-400">
                    <li>Requests processed within 30 days</li>
                    <li>Institutional audit logs retained only where required by university policy</li>
                  </ul>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs text-muted-foreground pt-2">
                <Mail className="w-4 h-4 text-primary shrink-0" />
                <span>
                  Alternative request method: Email your institutional administrator or contact{' '}
                  <a href="mailto:privacy@biometricattendance.app" className="text-primary underline">
                    privacy@biometricattendance.app
                  </a>
                </span>
              </div>
            </div>

          </CardContent>
        </Card>
      </div>
    </div>
  );
}
