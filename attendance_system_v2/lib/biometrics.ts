import { NativeBiometric } from '@capgo/capacitor-native-biometric';
import { Camera } from '@capacitor/camera';

export async function handleBiometricAuth(reason: string = 'Verify your identity'): Promise<boolean> {
  try {
    // Check camera permission for face ID if necessary, mostly needed on Android side for some plugins
    // though the capgo native biometric handles it natively, asking for camera perms upfront 
    // avoids 'could not access camera' edge cases if Face unlock is configured to require it.
    try {
      const cameraStatus = await Camera.checkPermissions();
      if (cameraStatus.camera !== 'granted') {
        await Camera.requestPermissions();
      }
    } catch (permError) {
      console.warn("Camera permission check skipped or failed", permError);
    }

    const available = await NativeBiometric.isAvailable();
    if (!available.isAvailable) {
      throw new Error('Biometric authentication is not available on this device');
    }

    await NativeBiometric.verifyIdentity({
      reason,
      title: 'Biometric Authentication',
      subtitle: 'Please authenticate to continue',
      description: 'Used for secure attendance tracking',
      maxAttempts: 3,
      useFallback: true, // Use pin/password if biometric fails
      allowedAuthenticators: ['BIOMETRIC_STRONG', 'BIOMETRIC_WEAK', 'DEVICE_CREDENTIAL'],
    } as any);

    return true; // Verification successful
  } catch (error: any) {
    if (error.code === 'user_cancel' || error.message?.includes('cancel')) {
      // User cancelled
      return false;
    }
    console.error('Biometric verification failed:', error);
    throw new Error(error.message || 'Biometric verification failed');
  }
}
