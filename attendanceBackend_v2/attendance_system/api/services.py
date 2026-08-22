import json
import os
import datetime
from cryptography.fernet import Fernet
from django.conf import settings
import uuid
# Ensure these are imported if needed, but services usually avoid circular imports. 
# If models are needed, import inside function or use apps.get_model

def get_fernet():
    return Fernet(settings.FERNET_KEY)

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
    Generates a plain UUID for BLE broadcasting. 
    The security is handled by database lookup on the backend.
    """
    return str(uuid.uuid4())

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
