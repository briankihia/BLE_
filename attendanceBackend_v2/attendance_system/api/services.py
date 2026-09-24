import json
import os
import datetime
import hmac
import hashlib
from cryptography.fernet import Fernet
from django.conf import settings
import uuid
# Ensure these are imported if needed, but services usually avoid circular imports. 
# If models are needed, import inside function or use apps.get_model

def get_fernet():
    return Fernet(settings.FERNET_KEY)

def format_hex_to_uuid(hex32: str) -> str:
    """
    Formats a 32-character hex string into a standard RFC 4122 v4 UUID format (8-4-4-4-12)
    with a dedicated 'a77d' (ATTD) namespace prefix for Attenda beacons.
    Matches the exact TypeScript implementation in offlineBLE.ts.
    """
    clean = "".join([c for c in str(hex32) if c in "0123456789abcdefABCDEF"]).ljust(32, '0')[:32].lower()
    return f"a77d{clean[4:8]}-{clean[8:12]}-4{clean[13:16]}-a{clean[17:20]}-{clean[20:32]}"

def generate_session_totp_tokens(session_seed: str, start_time_sec: float, duration_seconds: int = 18000, epoch_window_sec: int = 30) -> list:
    """
    Generates all valid deterministic TOTP UUID tokens for an offline session window.
    Spans from 30 minutes before start_time_sec to duration_seconds (default 5 hours).
    Each window slice is 30 seconds, generating deterministic UUIDs that match student detections.
    """
    if not session_seed:
        return []
    tokens = []
    start_slice = int((start_time_sec - 1800) // epoch_window_sec)
    end_slice = int((start_time_sec + duration_seconds) // epoch_window_sec)
    key = str(session_seed).encode('utf-8')
    for slice_idx in range(start_slice, end_slice + 1):
        message = f"{session_seed}:{slice_idx}".encode('utf-8')
        raw_hex = hmac.new(key, message, hashlib.sha256).hexdigest()
        tokens.append(format_hex_to_uuid(raw_hex))
    return tokens

def generate_qr_payload(user):
    """
    Generates an encrypted QR payload containing:
    - student_id
    - timestamp (ISO)
    - nonce (random hex)
    """
    payload = {
        "student_id": user.id,
        "timestamp": datetime.datetime.utcnow().isoformat(),
        "nonce": os.urandom(8).hex()
    }
    json_bytes = json.dumps(payload).encode('utf-8')
    encrypted = get_fernet().encrypt(json_bytes)
    return encrypted.decode('utf-8')

def decrypt_payload(token):
    """
    Decrypts the token and returns the payload dict.
    Raises cleanup exceptions if invalid.
    """
    try:
        decrypted_bytes = get_fernet().decrypt(token.encode('utf-8'))
        return json.loads(decrypted_bytes.decode('utf-8'))
    except Exception as e:
        return None

def generate_ble_handshake(session_id):
    """
    Generates an Attenda UUID for BLE broadcasting with the a77d prefix.
    The security is handled by database lookup on the backend.
    """
    raw_hex = os.urandom(16).hex()
    return format_hex_to_uuid(raw_hex)

def decrypt_ble_handshake(token):
    return decrypt_payload(token)

def generate_summary_report(session_id):
    """
    Background task to generate a summary report of present/absent students.
    For now, this just prints to console/logs.
    """
    # Avoid circular import at module level
    from .models import LectureSession, AttendanceRecord, User
    
    try:
        session = LectureSession.objects.get(id=session_id)
        records = AttendanceRecord.objects.filter(session=session)
        
        present_count = records.filter(biometric_verified=True).count()
        # Assuming all students in the system (or enrolled in course) should be there.
        # For this MVP, we might only count those who ATTEMPTED (scanned).
        # Or if we had a Course model with enrolled students, we'd use that.
        # Let's just report on the records we have.
        
        scanned_only_count = records.filter(lecturer_scanned=True, biometric_verified=False).count()
        
        report = f"""
        === SESSION SUMMARY REPORT ===
        Session ID: {session.id}
        Course: {session.course_code}
        Date: {session.start_time}
        
        Total Verified Present: {present_count}
        Scanned but Unverified: {scanned_only_count}
        
        (In a real system, this would be emailed or saved as a PDF)
        ==============================
        """
        print(report)
        # TODO: Save to a Report model or email lecturer
        
    except Exception as e:
        print(f"Error generating report for session {session_id}: {e}")

