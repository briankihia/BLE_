import type { Metadata, Viewport } from 'next'
import { Space_Grotesk, Inter, JetBrains_Mono } from 'next/font/google'

import './globals.css'
import { AuthProvider } from '@/context/AuthContext';
import { Toaster } from 'sonner';

const spaceGrotesk = Space_Grotesk({ 
  subsets: ['latin'],
  variable: '--font-space-grotesk',
  weight: ['500', '600', '700']
})

const inter = Inter({ 
  subsets: ['latin'],
  variable: '--font-inter',
  weight: ['400', '500', '600']
})

const jetbrainsMono = JetBrains_Mono({ 
  subsets: ['latin'],
  variable: '--font-mono',
  weight: ['400', '500']
})

export const metadata: Metadata = {
  title: 'Attenda — Proximity Attendance',
  description: 'Lecturer-Gated Proximity & Biometric Attendance System',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`dark ${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <body className="font-sans antialiased bg-[#0A0B0D] text-[#F2F3EF] selection:bg-[#5B6EF5]/30">
        <AuthProvider>
          {children}
          <Toaster 
            theme="dark" 
            toastOptions={{
              style: {
                background: '#131519',
                borderColor: '#24272E',
                color: '#F2F3EF',
              }
            }}
          />
        </AuthProvider>
      </body>
    </html>
  )
}

