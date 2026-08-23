import React from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ShieldCheck, Lock, Eye, Trash2, ArrowLeft, Smartphone } from 'lucide-react';

export const metadata = {
  title: 'Privacy Policy - Biometric Attendance',
  description: 'Privacy policy and data safety disclosure for Biometric Attendance System',
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-10 px-4">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/">
            <Button variant="ghost" size="sm" className="gap-2">
              <ArrowLeft className="w-4 h-4" /> Back to App
            </Button>
          </Link>
          <span className="text-xs text-muted-foreground">Last updated: August 2026</span>
        </div>

        <Card className="border-slate-200 dark:border-slate-800 shadow-sm">
          <CardHeader>
            <div className="flex items-center gap-3 mb-2">
              <ShieldCheck className="w-8 h-8 text-primary" />
              <div>
                <CardTitle className="text-2xl font-bold">Privacy Policy & Data Safety</CardTitle>
                <CardDescription>Biometric Attendance System</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-6 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            
            <section className="space-y-2">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                1. Overview
              </h2>
              <p>
                The Biometric Attendance application (&quot;we&quot;, &quot;our&quot;, or &quot;the App&quot;) provides secure, 
                streamlined attendance tracking for educational institutions and organizations. 
                We are committed to safeguarding your personal data and ensuring full transparency regarding data collection, 
                usage, and storage in compliance with Google Play Developer Programme Policies and global data protection standards.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Lock className="w-5 h-5 text-indigo-500" />
                2. Information We Collect and Process
              </h2>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <strong>Account & Academic Information:</strong> Name, Email, Student/Employee identifier, and Course enrollment information required for institutional authentication and record-keeping.
                </li>
                <li>
                  <strong>Identity Verification Data:</strong> The application may access on-device verification features and the camera to authenticate user identity during attendance sessions. Biometric verifications are processed locally using your device's built-in security features; raw biometric templates are not stored on our external servers.
                </li>
                <li>
                  <strong>Presence Verification & Proximity:</strong> Short-range wireless connectivity is utilized solely to confirm physical presence within authorized attendance sessions. We do not collect, track, or store your geographical or GPS location.
                </li>
                <li>
                  <strong>Diagnostic & Session Data:</strong> Technical device identifiers (such as operating system version and app performance metrics) are processed to secure user sessions and ensure service reliability.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Eye className="w-5 h-5 text-teal-500" />
                3. How We Use Your Information
              </h2>
              <ul className="list-disc pl-5 space-y-1">
                <li>Authenticating authorized participants and administrators.</li>
                <li>Accurately recording attendance timestamps for authorized sessions.</li>
                <li>Maintaining academic and institutional integrity.</li>
                <li>We <strong>do not</strong> sell, rent, monetize, or disclose personal data to third parties or advertisers.</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-blue-500" />
                4. Data Security & Storage
              </h2>
              <p>
                All network transmissions between the App and our backend servers are encrypted using modern Transport Layer Security (HTTPS / TLS 1.3 / WSS). Data access is restricted strictly to authorized administrative personnel and session lecturers.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Trash2 className="w-5 h-5 text-rose-500" />
                5. Account & Data Deletion Policy
              </h2>
              <p>
                In accordance with Google Play data safety policies, users have full control over their account and personal information. You may request the deletion of your account and all associated attendance history at any time.
              </p>
              <div className="bg-slate-100 dark:bg-slate-900 p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                <p className="font-semibold text-slate-900 dark:text-slate-100">How to request data deletion:</p>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Online Request Form: Visit our dedicated <Link href="/delete-account" className="text-primary underline font-medium">Account & Data Deletion Portal</Link>.</li>
                  <li>In the app: Navigate to your <strong>Profile &gt; Settings &gt; Delete Account</strong>.</li>
                  <li>Via Email: Send an account deletion request to our support team at <code>privacy@biometricattendance.app</code> with your registered student/employee ID.</li>
                </ol>
                <p className="text-xs text-muted-foreground pt-1">
                  Upon receiving a deletion request, all personal identifiers, biometric registration records, and session history will be permanently deleted from active databases within 30 days.
                </p>
              </div>
            </section>

            <section className="space-y-2">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                6. Contact Us
              </h2>
              <p>
                If you have questions or concerns regarding this Privacy Policy, please contact our Data Protection Officer at:
                <br />
                <strong className="text-primary">Email:</strong> privacy@biometricattendance.app
              </p>
            </section>

          </CardContent>
        </Card>
      </div>
    </div>
  );
}
