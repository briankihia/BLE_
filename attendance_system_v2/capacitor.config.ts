import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.biometric.attendance',
  appName: 'BiometricAttendance',
  webDir: 'out',
  server: {
    url: 'https://attendance-system-v2-tjhe.vercel.app',
    cleartext: false
  }
};

export default config;
