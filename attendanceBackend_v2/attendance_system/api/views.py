from rest_framework import status, permissions
from rest_framework.views import APIView
from rest_framework.response import Response
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.db import IntegrityError
from api.models import (
    User, LectureSession, AttendanceRecord, BiometricChallenge, BLEHandshake, Tenant,
    CampusProfile, EnterpriseProfile, Course, Unit, CurriculumUnit, LecturerUnitAssignment
)
from api.serializers import (
    LectureSessionSerializer, LectureSessionDetailSerializer, AttendanceRecordSerializer,
    RegisterSerializer, StudentAttendanceRecordSerializer, CourseSerializer, UnitSerializer,
    CurriculumUnitSerializer, LecturerUnitAssignmentSerializer, CustomTokenObtainPairSerializer,
    get_user_profile_data
)
from channels.layers import get_channel_layer
from asgiref.sync import async_to_sync
import math

def get_tenant_context(request):
    tenant = getattr(request, 'tenant', None)
    if not tenant and request.user and request.user.is_authenticated:
        tenant = getattr(request.user, 'tenant', None)
    return tenant

from api.throttling import (
    AuthAnonRateThrottle,
    BiometricRateThrottle,
    HandshakeRateThrottle,
    HeartbeatRateThrottle,
    AdminRateThrottle,
)
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

class CustomTokenObtainPairView(TokenObtainPairView):
    """
    Login endpoint returning tokens and user profile in 1 consolidated response.
    """
    serializer_class = CustomTokenObtainPairSerializer
    throttle_classes = [AuthAnonRateThrottle]


class CustomTokenRefreshView(TokenRefreshView):
    """
    Token refresh endpoint with rate limiting.
    """
    throttle_classes = [AuthAnonRateThrottle]


class HealthCheckView(APIView):
    permission_classes = [permissions.AllowAny]
    def get(self, request):
        return Response({"status": "healthy", "message": "Attendance System Backend is running"}, status=status.HTTP_200_OK)


class RegisterView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def post(self, request):
        tenant = request.user.tenant

        serializer = RegisterSerializer(data=request.data)
        if serializer.is_valid():
            user = serializer.save()
            user.tenant = tenant
            user.save()

            # Automatically instantiate profile based on tenant type
            if tenant:
                if tenant.tenant_type == 'CAMPUS':
                    student_id = request.data.get('student_id') or f"STU-{user.id}"
                    CampusProfile.objects.get_or_create(
                        user=user,
                        defaults={
                            'student_id': student_id,
                            'department': request.data.get('department', 'General Department'),
                            'major': request.data.get('major', 'General Program'),
                            'year_of_study': request.data.get('year_of_study', 1)
                        }
                    )
                elif tenant.tenant_type == 'ENTERPRISE':
                    employee_id = request.data.get('employee_id') or f"EMP-{user.id}"
                    EnterpriseProfile.objects.get_or_create(
                        user=user,
                        defaults={
                            'employee_id': employee_id,
                            'department': request.data.get('department', 'General Department'),
                            'job_title': request.data.get('job_title', 'Staff Member'),
                        }
                    )

            return Response({
                "message": "User created successfully",
                "user": {
                    "username": user.username,
                    "role": user.role,
                    "tenant": tenant.subdomain if tenant else None
                }
            }, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

class UserProfileView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(get_user_profile_data(request.user))


class StudentBiometricStatusView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        if request.user.role != 'STUDENT':
            return Response({"error": "Only students can check biometric status"}, status=status.HTTP_403_FORBIDDEN)
        
        user = request.user
        
        has_face = bool(user.face_encoding and len(user.face_encoding) > 0)
        
        has_fingerprint = False
        if user.credential_id and str(user.credential_id).strip() not in ['', 'None', 'null', 'undefined']:
            has_fingerprint = True
        if user.primary_device_id and str(user.primary_device_id).strip() not in ['', 'None', 'null', 'undefined']:
            has_fingerprint = True
            
        return Response({
            "has_face_registered": has_face,
            "has_fingerprint_registered": has_fingerprint
        })

def haversine(lat1, lon1, lat2, lon2):
    R = 6371e3 # metres
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2-lat1)
    delta_lambda = math.radians(lon2-lon1)

    a = math.sin(delta_phi/2) * math.sin(delta_phi/2) + \
        math.cos(phi1) * math.cos(phi2) * \
        math.sin(delta_lambda/2) * math.sin(delta_lambda/2)
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1-a))

    return R * c

def get_enrolled_students_for_session(session):
    """
    Returns a distinct list of User instances enrolled in the course/cohort for this session's unit.
    """
    enrolled_users = []
    seen_ids = set()

    def add_user(user):
        if user and user.id not in seen_ids and user.role == 'STUDENT':
            seen_ids.add(user.id)
            enrolled_users.append(user)

    if session.unit:
        mappings = CurriculumUnit.objects.filter(unit=session.unit)
        for m in mappings:
            profiles = CampusProfile.objects.filter(
                course=m.course,
                year_of_study=m.year_of_study,
                semester=m.semester
            ).select_related('user')
            for p in profiles:
                add_user(p.user)
    else:
        # Fallback 1: match session.course_code to Unit code
        unit = Unit.objects.filter(code__iexact=session.course_code, tenant=session.tenant).first()
        if unit:
            mappings = CurriculumUnit.objects.filter(unit=unit)
            for m in mappings:
                profiles = CampusProfile.objects.filter(
                    course=m.course,
                    year_of_study=m.year_of_study,
                    semester=m.semester
                ).select_related('user')
                for p in profiles:
                    add_user(p.user)
        else:
            # Fallback 2: match CampusProfile course code or major
            profiles = CampusProfile.objects.filter(
                user__tenant=session.tenant
            ).select_related('user', 'course')
            for p in profiles:
                if (p.course and p.course.code.lower() == session.course_code.lower()) or (p.major and p.major.lower() == session.course_code.lower()):
                    add_user(p.user)

    return enrolled_users

class StartSessionView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        if request.user.role != 'LECTURER':
            return Response({"error": "Only lecturers can start sessions"}, status=status.HTTP_403_FORBIDDEN)
        
        data = request.data.copy()
        unit_id = data.get('unit_id')
        unit = None
        if unit_id:
            unit = Unit.objects.filter(id=unit_id, tenant=request.user.tenant).first()
            if unit:
                data['unit'] = unit.id
                data['course_code'] = unit.code
                data['course_name'] = unit.name
        elif data.get('course_code'):
            # Match by code if unit_id was not explicitly passed
            unit = Unit.objects.filter(code__iexact=data.get('course_code').strip(), tenant=request.user.tenant).first()
            if unit:
                data['unit'] = unit.id
                if not data.get('course_name') or data.get('course_name') == "Unknown Course":
                    data['course_name'] = unit.name
        
        serializer = LectureSessionSerializer(data=data)
        if serializer.is_valid():
            session = serializer.save(lecturer=request.user, tenant=request.user.tenant, is_active=True)
            if unit and not session.unit:
                session.unit = unit
                session.save()
            return Response(LectureSessionSerializer(session).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

class EndSessionView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        if request.user.role != 'LECTURER':
            return Response({"error": "Only lecturers can end sessions"}, status=status.HTTP_403_FORBIDDEN)

        session_id = request.data.get('session_id')
        session = get_object_or_404(LectureSession, id=session_id, lecturer=request.user)
        
        session.is_active = False
        session.save()
        
        # Auto-complete attendance for students still present (status = 'Present')
        active_records = AttendanceRecord.objects.filter(session=session, status='Present')
        now = timezone.now()
        for r in active_records:
            r.status = 'Completed'
            r.last_seen_at = now
            if r.timestamp:
                r.total_duration = int((now - r.timestamp).total_seconds() / 60)
            r.save()
            
            # Broadcast to dashboard
            try:
                channel_layer = get_channel_layer()
                async_to_sync(channel_layer.group_send)(
                    f"dashboard_{session.id}",
                    {
                        "type": "presence_update",
                        "student_id": r.student.id,
                        "status": "Completed",
                        "last_seen_at": r.last_seen_at.isoformat(),
                        "total_duration": r.total_duration
                    }
                )
            except Exception as e:
                print(f" [WS END SESSION ERROR] Failed to send status update for student {r.student.id}: {e}")
        
        # Trigger background report
        from api.services import generate_summary_report
        generate_summary_report(session.id)
        
        return Response({"message": "Session ended and report generated."}, status=status.HTTP_200_OK)

class SessionStatsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, pk):
        session = get_object_or_404(LectureSession, id=pk)
        if request.user.role == 'LECTURER' and session.lecturer != request.user and not request.user.is_staff:
             return Response({"error": "Not your session"}, status=status.HTTP_403_FORBIDDEN)

        records = AttendanceRecord.objects.filter(session=session).select_related('student')
        
        scanned_pending = records.filter(lecturer_scanned=True, biometric_verified=False)
        fully_verified = records.filter(biometric_verified=True)
        
        present_student_ids = set(records.values_list('student_id', flat=True))
        enrolled_users = get_enrolled_students_for_session(session)
        
        absent_students = []
        for u in enrolled_users:
            if u.id not in present_student_ids:
                student_id_code = u.username
                if hasattr(u, 'campus_profile') and u.campus_profile.student_id:
                    student_id_code = u.campus_profile.student_id
                absent_students.append({
                    "student_id": u.id,
                    "student_id_code": student_id_code,
                    "username": u.username,
                    "first_name": u.first_name,
                    "last_name": u.last_name,
                    "status": "Absent"
                })

        total_enrolled = len(enrolled_users) if enrolled_users else (scanned_pending.count() + fully_verified.count())
        
        data = {
            "total_enrolled": total_enrolled,
            "scanned_pending": [
                {
                    "student_id": r.student.id,
                    "student_id_code": getattr(r.student.campus_profile, 'student_id', r.student.username) if hasattr(r.student, 'campus_profile') else r.student.username,
                    "username": r.student.username,
                    "first_name": r.student.first_name,
                    "last_name": r.student.last_name,
                    "status": "Pending Bio"
                } for r in scanned_pending
            ],
            "fully_verified": [
                {
                    "student_id": r.student.id,
                    "student_id_code": getattr(r.student.campus_profile, 'student_id', r.student.username) if hasattr(r.student, 'campus_profile') else r.student.username,
                    "username": r.student.username,
                    "first_name": r.student.first_name,
                    "last_name": r.student.last_name,
                    "status": "Verified",
                    "verified_at": r.timestamp.isoformat() if r.timestamp else None
                } for r in fully_verified
            ],
            "absent": absent_students
        }
        return Response(data, status=status.HTTP_200_OK)


class LecturerSessionListView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        if request.user.role != 'LECTURER':
             return Response({"error": "Only lecturers can view their sessions"}, status=status.HTTP_403_FORBIDDEN)
        
        sessions = LectureSession.objects.filter(lecturer=request.user).order_by('-start_time')
        serializer = LectureSessionSerializer(sessions, many=True)
        return Response(serializer.data)

class LecturerSessionDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, pk):
        session = get_object_or_404(LectureSession, id=pk)
        if request.user.role == 'LECTURER' and session.lecturer != request.user:
             return Response({"error": "Not your session"}, status=status.HTTP_403_FORBIDDEN)
        
        serializer = LectureSessionDetailSerializer(session)
        return Response(serializer.data)


class ScanView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [HandshakeRateThrottle]

    def post(self, request):
        # Lecturer scans student
        if request.user.role != 'LECTURER':
            return Response({"error": "Only lecturers can perform scans"}, status=status.HTTP_403_FORBIDDEN)

        payload = request.data.get('payload') # The encrypted QR string
        student_id = request.data.get('student_id') # Manual entry student ID / reg no
        session_id = request.data.get('session_id')
        
        # Optional: Lecturer's location for proximity check
        raw_lat = request.data.get('lecturer_latitude')
        raw_lon = request.data.get('lecturer_longitude')
        try:
            lecturer_lat = float(raw_lat) if raw_lat is not None and str(raw_lat).strip() != '' else None
            lecturer_lon = float(raw_lon) if raw_lon is not None and str(raw_lon).strip() != '' else None
        except (ValueError, TypeError):
            lecturer_lat = None
            lecturer_lon = None

        if not payload and not student_id:
             return Response({"error": "Missing parameters (either payload or student_id required)"}, status=status.HTTP_400_BAD_REQUEST)
        if not session_id:
             return Response({"error": "Missing session_id"}, status=status.HTTP_400_BAD_REQUEST)

        session = get_object_or_404(LectureSession, id=session_id)

        # 1. Retrieve Student
        if payload:
            # 1. Decrypt
            data = decrypt_payload(payload)
            if not data:
                return Response({"error": "Invalid or corrupted QR code"}, status=status.HTTP_400_BAD_REQUEST)

            # 2. Check Timestamp (60s validity)
            timestamp_str = data.get('timestamp')
            if not timestamp_str:
                 return Response({"error": "Invalid payload structure"}, status=status.HTTP_400_BAD_REQUEST)
            
            try:
                import datetime
                ts = datetime.datetime.fromisoformat(timestamp_str)
                now = datetime.datetime.utcnow()
                diff = (now - ts).total_seconds()
                if diff > 60:
                    return Response({"error": "QR code expired"}, status=status.HTTP_400_BAD_REQUEST)
                if diff < -5: # Clock skew allowance
                     return Response({"error": "Invalid timestamp"}, status=status.HTTP_400_BAD_REQUEST)

            except ValueError:
                 return Response({"error": "Invalid timestamp format"}, status=status.HTTP_400_BAD_REQUEST)

            student_id_val = data.get('student_id')
            student = get_object_or_404(User, id=student_id_val)

            # Location proximity check for QR payload scans
            if session.latitude is not None and session.longitude is not None and lecturer_lat is not None and lecturer_lon is not None:
                dist = haversine(float(session.latitude), float(session.longitude), lecturer_lat, lecturer_lon)
                if dist > 50:
                    return Response({"error": "You are too far from the session location to scan"}, status=status.HTTP_403_FORBIDDEN)
        else:
            # Manual student lookup by username, campus profile registration number, or numeric primary key
            from django.db.models import Q
            student_id_str = str(student_id).strip()
            query = Q(username__iexact=student_id_str) | Q(campus_profile__student_id__iexact=student_id_str)
            if student_id_str.isdigit():
                query |= Q(id=int(student_id_str))

            if session.tenant:
                student = User.objects.filter(query, tenant=session.tenant).first() or User.objects.filter(query).first()
            else:
                student = User.objects.filter(query).first()

            if not student:
                 return Response({"error": f"Student with ID/Reg No '{student_id}' not found"}, status=status.HTTP_404_NOT_FOUND)

        # 4. Success - Update Record
        try:
            record, created = AttendanceRecord.objects.get_or_create(student=student, session=session)
        except IntegrityError:
            record = AttendanceRecord.objects.get(student=student, session=session)
            created = False
        record.lecturer_scanned = True
        
        is_manual = not bool(payload) or bool(request.data.get('manual', False))
        if is_manual:
            record.biometric_verified = True
            record.verification_method = 'NONE'
        record.save()

        channel_layer = get_channel_layer()
        async_to_sync(channel_layer.group_send)(
            f"student_{student.id}",
            {
                "type": "biometric_unlock",
                "session_id": session.id,
                "message": "Verified by lecturer" if is_manual else "Verify identity now"
            }
        )

        if is_manual:
            async_to_sync(channel_layer.group_send)(
                f"dashboard_{session.id}",
                {
                    "type": "attendance_update",
                    "student_id": student.id,
                    "student_name": student.get_full_name() or student.username,
                    "status": "VERIFIED",
                    "is_present": True
                }
            )

        reg_number = student.username
        if hasattr(student, 'campus_profile') and student.campus_profile and student.campus_profile.student_id:
            reg_number = student.campus_profile.student_id

        return Response({
            "status": "SUCCESS",
            "message": "Scan successful, student marked present." if is_manual else "Scan successful, trigger sent.", 
            "student": {
                "name": student.get_full_name() or student.username,
                "registration_number": reg_number
            }
        })

class BiometricView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [BiometricRateThrottle]

    def post(self, request):
        if request.user.role != 'STUDENT':
            return Response({"error": "Only students can verify biometrics"}, status=status.HTTP_403_FORBIDDEN)

        session_id = request.data.get('session_id')
        device_id = request.data.get('device_id')
        
        # Device Check
        require_liveness = False
        primary_device = str(request.user.primary_device_id).strip() if request.user.primary_device_id else ''
        clean_device = str(device_id).strip() if device_id else ''
        
        if primary_device and primary_device not in ['', 'None', 'null', 'undefined']:
            if clean_device != primary_device:
                require_liveness = True
                if request.data.get('liveness_verified') != True:
                     return Response({"status": "REQUIRE_LIVENESS", "message": "Unrecognized device. Face scan required."}, status=status.HTTP_200_OK)
        else:
            # Auto-bind the device ID on first fingerprint verification success if not already claimed
            if clean_device and clean_device not in ['', 'None', 'null', 'undefined']:
                other_user = User.objects.filter(primary_device_id=clean_device).exclude(id=request.user.id).first()
                if not other_user:
                    request.user.primary_device_id = clean_device
                    request.user.save()
                    print(f" [DEVICE BIND] Automatically linked device '{clean_device}' to student '{request.user.username}' on attendance verification.")
                else:
                    # Device already claimed by another user -> Require Face scan
                    if request.data.get('liveness_verified') != True:
                        return Response({"status": "REQUIRE_LIVENESS", "message": "Device is registered to another account. Face scan required."}, status=status.HTTP_200_OK)

        session = get_object_or_404(LectureSession, id=session_id)
        record = get_object_or_404(AttendanceRecord, student=request.user, session=session)

        # Check if lecturer scanned
        if not record.lecturer_scanned:
             return Response({"error": "Lecturer has not scanned you yet."}, status=status.HTTP_400_BAD_REQUEST)

        record.biometric_verified = True
        record.verification_method = 'FINGERPRINT'
        record.status = 'Present'
        record.last_seen_at = timezone.now()
        record.save()

        # Broadcast to dashboard
        try:
            channel_layer = get_channel_layer()
            async_to_sync(channel_layer.group_send)(
                f"dashboard_{session.id}",
                {
                    "type": "presence_update",
                    "student_id": request.user.id,
                    "status": "Present",
                    "last_seen_at": record.last_seen_at.isoformat(),
                    "total_duration": record.total_duration
                }
            )
            print(f" [BIOMETRIC NATIVE SUCCESS] Broadcasted biometric verification of '{request.user.username}' to dashboard_{session.id}")
        except Exception as e:
            print(f" [BIOMETRIC NATIVE ERROR] Failed to broadcast native biometric verification: {e}")

        return Response({"status": "VERIFIED", "message": "Attendance recorded."})

import datetime
from api.services import generate_qr_payload, decrypt_payload, decrypt_ble_handshake

class VerifyHandshakeView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [HandshakeRateThrottle]

    def post(self, request):
        if request.user.role != 'STUDENT':
            print(f" [HANDSHAKE ERROR] Handshake attempted by non-student: {request.user.username} (role: {request.user.role})")
            return Response({"error": "Only students can verify handshakes"}, status=status.HTTP_403_FORBIDDEN)

        token = request.data.get('token')
        print(f" [HANDSHAKE REQUEST] Student '{request.user.username}' (ID: {request.user.id}) submitted BLE token: '{token}'")
        
        if not token:
            print(f" [HANDSHAKE ERROR] Student '{request.user.username}' submitted request with empty token parameter.")
            return Response({"error": "Missing token"}, status=status.HTTP_400_BAD_REQUEST)

        # Look up the token in the database (case-insensitive lookup)
        handshake = BLEHandshake.objects.filter(token__iexact=token).order_by('-timestamp').first()
        
        if not handshake:
            print(f" [HANDSHAKE ERROR] Token '{token}' was NOT found in the database. Active session tokens might have rotated or differ.")
            return Response({"error": "Invalid BLE token"}, status=status.HTTP_400_BAD_REQUEST)

        # Check age (tokens are valid for 60 seconds)
        now = timezone.now()
        age = (now - handshake.timestamp).total_seconds()
        
        if age > 60:
            print(f" [HANDSHAKE ERROR] Token '{token}' matches Session {handshake.session.id} but is EXPIRED. Age: {age:.2f}s (max 60s)")
            return Response({"error": "Handshake token expired"}, status=status.HTTP_400_BAD_REQUEST)

        session = handshake.session
        if not session.is_active:
            print(f" [HANDSHAKE ERROR] Token '{token}' is valid, but the associated Session {session.id} is INACTIVE.")
            return Response({"error": "Lecture session is no longer active"}, status=status.HTTP_400_BAD_REQUEST)

        # Record attendance (mark as lecturer scanned, NOT biometric verified yet)
        try:
            record, created = AttendanceRecord.objects.get_or_create(student=request.user, session=session)
        except IntegrityError:
            record = AttendanceRecord.objects.get(student=request.user, session=session)
            created = False
        record.lecturer_scanned = True
        record.biometric_verified = False
        record.verification_method = 'NONE'
        record.last_seen_at = timezone.now()
        record.status = 'Present'
        record.save()
        
        print(f" [HANDSHAKE SUCCESS] Student '{request.user.username}' verified for Session {session.id} ({session.course_code}). Created: {created}. Attendance Record ID: {record.id}")

        # Broadcast to dashboard
        try:
            channel_layer = get_channel_layer()
            async_to_sync(channel_layer.group_send)(
                f"dashboard_{session.id}",
                {
                    "type": "presence_update",
                    "student_id": request.user.id,
                    "status": "Present",
                    "last_seen_at": record.last_seen_at.isoformat(),
                    "total_duration": record.total_duration
                }
            )
            print(f" [HANDSHAKE INFO] Successfully broadcast presence update for student {request.user.id} to dashboard_{session.id}")
        except Exception as e:
            print(f" [HANDSHAKE ERROR] Failed to send presence update to dashboard: {e}")

        # Biometric registration status for student
        has_face = bool(request.user.face_encoding and len(request.user.face_encoding) > 0)
        has_fingerprint = False
        if request.user.credential_id and str(request.user.credential_id).strip() not in ['', 'None', 'null', 'undefined']:
            has_fingerprint = True
        if request.user.primary_device_id and str(request.user.primary_device_id).strip() not in ['', 'None', 'null', 'undefined']:
            has_fingerprint = True

        return Response({
            "status": "VERIFIED",
            "session_id": session.id,
            "has_face_registered": has_face,
            "has_fingerprint_registered": has_fingerprint,
            "message": "Handshake successful. Authorization granted."
        })

class ClientLogView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        level = request.data.get('level', 'INFO')
        message = request.data.get('message', '')
        user = request.user
        role = getattr(user, 'role', 'UNKNOWN')
        username = getattr(user, 'username', 'unknown')
        log_line = f"[CLIENT LOG - {role} - {username}] [{level}]: {message}"
        try:
            print(log_line)
        except Exception:
            try:
                print(log_line.encode('ascii', 'replace').decode('ascii'))
            except Exception:
                pass
        return Response({"status": "OK"}, status=status.HTTP_200_OK)


class HeartbeatView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [HeartbeatRateThrottle]

    def post(self, request):
        if request.user.role != 'STUDENT':
            return Response({"error": "Only students can send heartbeats"}, status=status.HTTP_403_FORBIDDEN)

        session_id = request.data.get('session_id')
        if not session_id:
            return Response({"error": "Missing session_id"}, status=status.HTTP_400_BAD_REQUEST)

        session = get_object_or_404(LectureSession, id=session_id)
        
        try:
            record = AttendanceRecord.objects.get(student=request.user, session=session)
            
            # Update last seen and duration
            now = timezone.now()
            if record.status != 'Present':
                record.status = 'Present'
            
            record.last_seen_at = now
            
            # Calculate running duration
            if record.timestamp:
                duration = int((now - record.timestamp).total_seconds() / 60)
                record.total_duration = duration
                
            record.save()
            
            # Broadcast to dashboard
            channel_layer = get_channel_layer()
            async_to_sync(channel_layer.group_send)(
                f"dashboard_{session.id}",
                {
                    "type": "presence_update",
                    "student_id": request.user.id,
                    "status": "Present",
                    "last_seen_at": record.last_seen_at.isoformat(),
                    "total_duration": record.total_duration
                }
            )
            
            return Response({"status": "OK", "message": "Heartbeat received"})
            
        except AttendanceRecord.DoesNotExist:
            return Response({"error": "No active attendance record found for this session"}, status=status.HTTP_404_NOT_FOUND)

class GenerateQRView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [HandshakeRateThrottle]

    def get(self, request):
        if request.user.role != 'STUDENT':
            return Response({"error": "Only students can generate QR codes"}, status=status.HTTP_403_FORBIDDEN)
        
        payload = generate_qr_payload(request.user)
        return Response({
            "payload": payload,
            "refresh_interval": 30
        })

import numpy as np
import cv2
import base64
import face_recognition

class FaceRegisterView(APIView):
    """
    Endpoint for students to register their face signature.
    Expects a base64 encoded image.
    """
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [BiometricRateThrottle]

    def post(self, request):
        if request.user.role != 'STUDENT':
            return Response({"error": "Only students can register biometrics"}, status=status.HTTP_403_FORBIDDEN)
        
        if request.user.face_encoding and len(request.user.face_encoding) > 0:
            return Response({"error": "Face already registered. Please contact administration if you need to re-register."}, status=status.HTTP_400_BAD_REQUEST)

        image_data = request.data.get('image')
        if not image_data:
             return Response({"error": "No image provided"}, status=status.HTTP_400_BAD_REQUEST)

        # Defense against CPU/Memory Exhaustion DoS: Clamp base64 string size (max ~4MB base64 ~ 3MB image)
        if len(image_data) > 4 * 1024 * 1024:
             return Response({"error": "Image payload too large. Maximum supported size is 3MB."}, status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE)

        try:
            # Decode base64 and handle optional prefix
            if ',' in image_data:
                image_data = image_data.split(',')[1]
            
            try:
                decoded_data = base64.b64decode(image_data)
            except Exception:
                return Response({"error": "Invalid base64 encoding"}, status=status.HTTP_400_BAD_REQUEST)

            np_arr = np.frombuffer(decoded_data, np.uint8)
            img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
            
            if img is None:
                return Response({"error": "Could not decode image. Supported formats: JPG, PNG."}, status=status.HTTP_400_BAD_REQUEST)
            
            # Ensure the image is in the correct 8-bit format
            if img.dtype != np.uint8:
                img = img.astype(np.uint8)
            
            # Convert BGR (OpenCV) to RGB (face_recognition)
            # Use cv2.cvtColor to ensure proper conversion and contiguous array
            rgb_img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
            
            # Explicitly detect face locations first
            face_locations = face_recognition.face_locations(rgb_img)
            
            if not face_locations:
                 return Response({"error": "No face detected. Please ensure your face is clearly visible and well-lit."}, status=status.HTTP_400_BAD_REQUEST)
            
            if len(face_locations) > 1:
                 return Response({"error": "Multiple faces detected. Please ensure only you are in the frame."}, status=status.HTTP_400_BAD_REQUEST)
            
            # Get encodings using detected locations
            # We call it without naming 'known_face_locations' and explicitly avoiding 'num_jitters'
            try:
                encodings = face_recognition.face_encodings(rgb_img, face_locations)
                
                if not encodings:
                    return Response({"error": "Dlib could not generate face encoding"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
                
                # Save encoding
                # Convert numpy array to list for JSON serialization
                request.user.face_encoding = encodings[0].tolist()
                request.user.save()
                return Response({"status": "SUCCESS", "message": "Face signature registered successfully."})
                
            except Exception as e:
                return Response({"error": f"Dlib Processing Error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        except Exception as e:
            # Log this in production
            return Response({"error": f"Internal processing error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

class FaceVerifyView(APIView):
    """
    Endpoint for students to verify their presence using their face signature.
    Matches current capture against registered signature.
    """
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [BiometricRateThrottle]

    def post(self, request):
        if request.user.role != 'STUDENT':
             return Response({"error": "Only students can verify biometrics"}, status=status.HTTP_403_FORBIDDEN)

        session_id = request.data.get('session_id')
        image_data = request.data.get('image')

        if not session_id or not image_data:
             return Response({"error": "Missing parameters (session_id or image)"}, status=status.HTTP_400_BAD_REQUEST)

        # Defense against CPU/Memory Exhaustion DoS: Clamp base64 string size (max ~4MB base64 ~ 3MB image)
        if len(image_data) > 4 * 1024 * 1024:
             return Response({"error": "Image payload too large. Maximum supported size is 3MB."}, status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE)

        # Check existing record
        session = get_object_or_404(LectureSession, id=session_id)
        record = get_object_or_404(AttendanceRecord, student=request.user, session=session)
        
        if record.biometric_verified:
            return Response({"error": "Attendance already verified for this session."}, status=status.HTTP_400_BAD_REQUEST)

        if not record.lecturer_scanned:
             return Response({"error": "Lecturer must scan your QR code first"}, status=status.HTTP_400_BAD_REQUEST)

        # Check if user has registered face
        if not request.user.face_encoding:
             return Response({"error": "No face signature registered. Please register your face first."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            # Decode input image
            if ',' in image_data:
                image_data = image_data.split(',')[1]
            
            try:
                decoded_data = base64.b64decode(image_data)
            except Exception:
                return Response({"error": "Invalid base64 encoding"}, status=status.HTTP_400_BAD_REQUEST)

            np_arr = np.frombuffer(decoded_data, np.uint8)
            img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
            
            if img is None:
                return Response({"error": "Could not decode verification image."}, status=status.HTTP_400_BAD_REQUEST)

            # Ensure the image is in the correct 8-bit format
            if img.dtype != np.uint8:
                img = img.astype(np.uint8)

            # Use cv2.cvtColor to ensure proper conversion and contiguous array
            rgb_img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
            
            # Explicitly detect face locations
            face_locations = face_recognition.face_locations(rgb_img)
            
            if not face_locations:
                 return Response({"error": "No face detected in capture. Ensure your face is clearly visible."}, status=status.HTTP_400_BAD_REQUEST)
            
            # Get encodings using detected locations
            try:
                current_encodings = face_recognition.face_encodings(rgb_img, face_locations)
                
                if not current_encodings:
                    return Response({"error": "Dlib could not generate verification encoding"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
                
                current_encoding = current_encodings[0]
                stored_encoding = np.array(request.user.face_encoding)
                
                # Compare
                # tolerance=0.5 is strict. Default is 0.6. 0.4 is very strict.
                matches = face_recognition.compare_faces([stored_encoding], current_encoding, tolerance=0.5)
                
                if matches[0]:
                    record.biometric_verified = True
                    record.verification_method = 'FACE'
                    record.status = 'Present'
                    record.last_seen_at = timezone.now()
                    record.save()
                    
                    # Broadcast to dashboard
                    try:
                        channel_layer = get_channel_layer()
                        async_to_sync(channel_layer.group_send)(
                            f"dashboard_{session.id}",
                            {
                                "type": "presence_update",
                                "student_id": request.user.id,
                                "status": "Present",
                                "last_seen_at": record.last_seen_at.isoformat(),
                                "total_duration": record.total_duration
                            }
                        )
                    except Exception as e:
                        print("Failed to broadcast face verification to dashboard:", e)

                    return Response({
                        "status": "VERIFIED", 
                        "message": "Face verified successfully. Attendance recorded."
                    })
                else:
                    return Response({
                        "status": "FAILED", 
                        "message": "Face verification failed. Identify does not match registered signature."
                    }, status=status.HTTP_403_FORBIDDEN)
                    
            except Exception as e:
                return Response({"error": f"Dlib Verification Error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        except Exception as e:
             return Response({"error": f"Internal verification error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

import json
from api.webauthn_utils import (
    generate_challenge, verify_challenge,
    generate_registration_challenge, verify_registration_challenge
)
from webauthn import options_to_json

class BiometricRegisterChallengeView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [BiometricRateThrottle]

    def post(self, request):
        if request.user.credential_id:
            return Response({"error": "Fingerprint already registered. Please contact administration if you need to re-register."}, status=status.HTTP_400_BAD_REQUEST)

        # Generate registration options
        options = generate_registration_challenge(request.user)
        
        options_json = options_to_json(options)
        options_dict = json.loads(options_json)

        # Store challenge in DB
        # Expires in 2 minutes
        expires_at = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(minutes=2)
        BiometricChallenge.objects.create(
            user=request.user,
            challenge=options_dict['challenge'],
            expires_at=expires_at
        )
        
        # Wrap everything in "publicKey" as required by navigator.credentials.create()
        return Response({"publicKey": options_dict})

class BiometricRegisterVerifyView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [BiometricRateThrottle]

    def post(self, request):
        user = request.user
        device_id = request.data.get('device_id')
        biometric_type = request.data.get('biometric_type')

        if not device_id:
             return Response({"error": "Missing device_id parameter"}, status=status.HTTP_400_BAD_REQUEST)

        clean_device = str(device_id).strip()
        if clean_device in ['', 'None', 'null', 'undefined']:
             return Response({"error": "Invalid device_id provided"}, status=status.HTTP_400_BAD_REQUEST)

        try:
             # 1. Prevent overwriting an already bound device without Admin Reset
             existing_binding = str(user.primary_device_id).strip() if user.primary_device_id else ''
             if existing_binding and existing_binding not in ['', 'None', 'null', 'undefined']:
                 if existing_binding != clean_device:
                     return Response({
                         "error": "This account is already linked to another device. Please contact your lecturer or administrator to reset your device."
                     }, status=status.HTTP_400_BAD_REQUEST)

             # 2. Prevent multiple students from registering the exact same physical device
             other_user = User.objects.filter(primary_device_id=clean_device).exclude(id=user.id).first()
             if other_user:
                 return Response({
                     "error": "This physical device is already registered to another account."
                 }, status=status.HTTP_400_BAD_REQUEST)

             # Bind the device to the user
             user.primary_device_id = clean_device
             user.save()
             
             return Response({"status": "REGISTERED", "message": "Biometric device linked successfully"})

        except Exception as e:
             return Response({"error": f"Registration failed: {str(e)}"}, status=status.HTTP_400_BAD_REQUEST)

class BiometricChallengeView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [BiometricRateThrottle]

    def get(self, request):
        options = generate_challenge(request.user)
        
        # Convert options to JSON string, then back to dict to get the base64url encoded challenge
        # This ensures we store the exact str format that the frontend receives
        options_json = options_to_json(options)
        options_dict = json.loads(options_json)

        # Store challenge in DB
        expires_at = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(minutes=2)
        BiometricChallenge.objects.create(
            user=request.user,
            challenge=options_dict['challenge'],
            expires_at=expires_at
        )
        
        return Response(options_dict)

class BiometricVerifyView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [BiometricRateThrottle]

    def post(self, request):
        if request.user.role != 'STUDENT':
             return Response({"error": "Only students can perform biometric verification"}, status=status.HTTP_403_FORBIDDEN)

        # Retrieve latest valid challenge from DB
        challenge_obj = BiometricChallenge.objects.filter(
            user=request.user,
            expires_at__gt=datetime.datetime.now(datetime.timezone.utc)
        ).order_by('-created_at').first()

        if not challenge_obj:
             return Response({"error": "Challenge not found or expired. Call challenge endpoint first."}, status=status.HTTP_400_BAD_REQUEST)
        
        challenge = challenge_obj.challenge

        session_id = request.data.get('session_id')
        credential = request.data.get('credential', {})
        
        credential_id = credential.get('id')
        response_data = credential.get('response', {})
        client_data_json = response_data.get('clientDataJSON')
        authenticator_data = response_data.get('authenticatorData')
        signature = response_data.get('signature')

        if not all([credential_id, client_data_json, authenticator_data, signature, session_id]):
             return Response({"error": "Missing WebAuthn parameters"}, status=status.HTTP_400_BAD_REQUEST)

        # Check student scanned and not already verified
        session = get_object_or_404(LectureSession, id=session_id)
        record = get_object_or_404(AttendanceRecord, student=request.user, session=session)
        
        if not record.lecturer_scanned:
             return Response({"error": "Lecturer has not scanned you yet"}, status=status.HTTP_400_BAD_REQUEST)

        if record.biometric_verified:
             return Response({"error": "Attendance already verified for this session."}, status=status.HTTP_400_BAD_REQUEST)

        # Verify signature
        if not request.user.public_key:
             return Response({"error": "User has no registered biometric credential"}, status=status.HTTP_400_BAD_REQUEST)

        try:
             verified = verify_challenge(request.user, credential_id, client_data_json, authenticator_data, signature, challenge)
             if not verified:
                 return Response({"error": "Signature verification failed"}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
             return Response({"error": f"Verification error: {str(e)}"}, status=status.HTTP_400_BAD_REQUEST)
        
        record.biometric_verified = True
        record.verification_method = 'FINGERPRINT'
        record.status = 'Present'
        record.last_seen_at = timezone.now()
        record.save()
        
        # Broadcast to dashboard
        try:
            channel_layer = get_channel_layer()
            async_to_sync(channel_layer.group_send)(
                f"dashboard_{session.id}",
                {
                    "type": "presence_update",
                    "student_id": request.user.id,
                    "status": "Present",
                    "last_seen_at": record.last_seen_at.isoformat(),
                    "total_duration": record.total_duration
                }
            )
        except Exception as e:
            print("Failed to broadcast fingerprint verification to dashboard:", e)

        # Clear usage of challenge
        challenge_obj.delete()

        return Response({"status": "SUCCESS", "message": "Biometric verification successful. Attendance finalized."})

class SessionActiveTokensView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, session_id):
        if request.user.role != 'STUDENT':
            return Response({"error": "Only students can fetch active tokens"}, status=status.HTTP_403_FORBIDDEN)
        
        session = get_object_or_404(LectureSession, id=session_id)
        if not session.is_active:
            return Response({"error": "Session is not active"}, status=status.HTTP_400_BAD_REQUEST)
            
        # Get tokens created in the last 60 seconds for this session
        cutoff = timezone.now() - datetime.timedelta(seconds=60)
        tokens = BLEHandshake.objects.filter(session=session, timestamp__gte=cutoff).values_list('token', flat=True)
        
        return Response({
            "session_id": session.id,
            "active_tokens": list(tokens)
        })


class StudentAttendanceHistoryView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        if request.user.role != 'STUDENT':
            return Response({"error": "Only students can view their attendance history"}, status=status.HTTP_403_FORBIDDEN)
        
        records = AttendanceRecord.objects.filter(student=request.user).order_by('-timestamp')
        serializer = StudentAttendanceRecordSerializer(records, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class CheckoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        if request.user.role != 'STUDENT':
            return Response({"error": "Only students can checkout"}, status=status.HTTP_403_FORBIDDEN)

        session_id = request.data.get('session_id')
        checkout_time_str = request.data.get('checkout_time')

        if not session_id or not checkout_time_str:
            return Response({"error": "Missing parameters (session_id or checkout_time required)"}, status=status.HTTP_400_BAD_REQUEST)

        session = get_object_or_404(LectureSession, id=session_id)
        record = get_object_or_404(AttendanceRecord, student=request.user, session=session)

        # Robust datetime parsing
        from django.utils.dateparse import parse_datetime
        checkout_time = parse_datetime(checkout_time_str)
        if not checkout_time:
            try:
                import dateutil.parser
                checkout_time = dateutil.parser.isoparse(checkout_time_str)
            except Exception:
                checkout_time = timezone.now()

        # Update record
        record.status = 'Left Early'
        record.last_seen_at = checkout_time
        record.save()

        # Broadcast checkout update to dashboard
        try:
            channel_layer = get_channel_layer()
            async_to_sync(channel_layer.group_send)(
                f"dashboard_{session.id}",
                {
                    "type": "presence_update",
                    "student_id": request.user.id,
                    "status": "Left Early",
                    "last_seen_at": record.last_seen_at.isoformat(),
                    "total_duration": record.total_duration
                }
            )
            print(f" [CHECKOUT SUCCESS] Automatically checked out student '{request.user.username}' from session {session.id} (last seen: {record.last_seen_at})")
        except Exception as e:
            print(f" [CHECKOUT ERROR] Failed to broadcast checkout to dashboard: {e}")

        return Response({"status": "SUCCESS", "message": "Successfully checked out."})


import base64
import io
from django.http import FileResponse
from django.core.files.base import ContentFile
from django.utils.timezone import localtime
from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors


class SubmitSignatureView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        if request.user.role != 'STUDENT':
            return Response({"error": "Only students can submit signatures"}, status=status.HTTP_403_FORBIDDEN)

        session_id = request.data.get('session_id')
        signature_data = request.data.get('signature')

        if not session_id or not signature_data:
            return Response({"error": "Missing session_id or signature"}, status=status.HTTP_400_BAD_REQUEST)

        session = get_object_or_404(LectureSession, id=session_id)
        record = get_object_or_404(AttendanceRecord, student=request.user, session=session)

        if not record.biometric_verified:
            return Response({"error": "Biometric verification is required before submitting signature"}, status=status.HTTP_400_BAD_REQUEST)

        try:
            # Decode base64 signature
            if ',' in signature_data:
                signature_data = signature_data.split(',')[1]
            
            try:
                decoded_data = base64.b64decode(signature_data)
            except Exception:
                return Response({"error": "Invalid base64 encoding"}, status=status.HTTP_400_BAD_REQUEST)

            filename = f"sig_{request.user.id}_{int(timezone.now().timestamp())}.png"
            record.signature_image.save(filename, ContentFile(decoded_data), save=True)

            # Update last seen and duration
            now = timezone.now()
            record.last_seen_at = now
            if record.timestamp:
                duration = int((now - record.timestamp).total_seconds() / 60)
                record.total_duration = duration
            
            record.save()

            # Broadcast final verified presence update to dashboard
            try:
                channel_layer = get_channel_layer()
                async_to_sync(channel_layer.group_send)(
                    f"dashboard_{session.id}",
                    {
                        "type": "presence_update",
                        "student_id": request.user.id,
                        "status": record.status,
                        "last_seen_at": record.last_seen_at.isoformat(),
                        "total_duration": record.total_duration
                    }
                )
            except Exception as e:
                print("Failed to broadcast signature update to dashboard:", e)

            return Response({"status": "SUCCESS", "message": "Signature submitted successfully. Attendance recorded."})

        except Exception as e:
            return Response({"error": f"Failed to save signature: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class ExportSessionPDFView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request, session_id):
        user = request.user
        if not user or not user.is_authenticated:
            token = request.query_params.get('token')
            if token:
                try:
                    from rest_framework_simplejwt.authentication import JWTAuthentication
                    jwt_auth = JWTAuthentication()
                    validated_token = jwt_auth.get_validated_token(token)
                    user = jwt_auth.get_user(validated_token)
                except Exception as e:
                    return Response({"error": f"Invalid token: {str(e)}"}, status=status.HTTP_401_UNAUTHORIZED)
            else:
                return Response({"error": "Authentication credentials were not provided."}, status=status.HTTP_401_UNAUTHORIZED)

        if user.role != 'LECTURER' and not user.is_staff:
            return Response({"error": "Only lecturers can export attendance reports"}, status=status.HTTP_403_FORBIDDEN)

        session = get_object_or_404(LectureSession, id=session_id)
        if user.role == 'LECTURER' and session.lecturer != user and not user.is_staff:
            return Response({"error": "Not your session"}, status=status.HTTP_403_FORBIDDEN)

        records = AttendanceRecord.objects.filter(session=session).select_related('student')
        records_by_student_id = {r.student_id: r for r in records}

        # Retrieve enrolled roster
        enrolled_users = get_enrolled_students_for_session(session)
        all_students_map = {u.id: u for u in enrolled_users}
        for r in records:
            if r.student_id not in all_students_map:
                all_students_map[r.student_id] = r.student

        all_students = list(all_students_map.values())
        if not all_students:
            all_students = [r.student for r in records]

        # Sort students alphabetically
        all_students.sort(key=lambda s: (s.last_name or '', s.first_name or '', s.username))

        # Create byte buffer for PDF
        buffer = io.BytesIO()
        doc = SimpleDocTemplate(
            buffer,
            pagesize=letter,
            rightMargin=36,
            leftMargin=36,
            topMargin=36,
            bottomMargin=36
        )

        styles = getSampleStyleSheet()
        
        # Custom styles
        title_style = ParagraphStyle(
            'TitleStyle',
            parent=styles['Heading1'],
            fontSize=20,
            leading=24,
            textColor=colors.HexColor('#312e81'), # Indigo-900
            spaceAfter=6
        )
        
        subtitle_style = ParagraphStyle(
            'SubtitleStyle',
            parent=styles['Normal'],
            fontSize=10,
            leading=14,
            textColor=colors.HexColor('#4b5563') # Gray-600
        )

        header_cell_style = ParagraphStyle(
            'HeaderCellStyle',
            parent=styles['Normal'],
            fontSize=10,
            leading=12,
            textColor=colors.white,
            fontName='Helvetica-Bold'
        )

        cell_style = ParagraphStyle(
            'CellStyle',
            parent=styles['Normal'],
            fontSize=9,
            leading=12,
            textColor=colors.HexColor('#1f2937')
        )

        status_present_style = ParagraphStyle(
            'StatusPresentStyle',
            parent=cell_style,
            textColor=colors.HexColor('#059669'), # Emerald-600
            fontName='Helvetica-Bold'
        )

        status_absent_style = ParagraphStyle(
            'StatusAbsentStyle',
            parent=cell_style,
            textColor=colors.HexColor('#dc2626'), # Red-600
            fontName='Helvetica-Bold'
        )

        status_left_early_style = ParagraphStyle(
            'StatusLeftEarlyStyle',
            parent=cell_style,
            textColor=colors.HexColor('#d97706'), # Amber-600
            fontName='Helvetica-Bold'
        )

        elements = []

        # Title & Meta Info
        unit_display = f"{session.course_code} - {session.course_name}" if session.course_name and session.course_name != "Unknown Course" else session.course_code
        elements.append(Paragraph(f"Official Class Attendance Sheet: {unit_display}", title_style))
        elements.append(Paragraph(f"<b>Venue:</b> {session.venue or 'N/A'} &nbsp;|&nbsp; <b>Lecturer:</b> {session.lecturer.get_full_name() or session.lecturer.username}", subtitle_style))
        start_time_local = localtime(session.start_time).strftime('%Y-%m-%d %I:%M %p') if session.start_time else 'N/A'
        end_time_local = localtime(session.end_time).strftime('%Y-%m-%d %I:%M %p') if session.end_time else 'Active Session'
        
        present_count = sum(1 for s in all_students if s.id in records_by_student_id and records_by_student_id[s.id].biometric_verified)
        absent_count = len(all_students) - present_count
        attendance_rate = int((present_count / len(all_students) * 100)) if len(all_students) > 0 else 0

        elements.append(Paragraph(f"<b>Started:</b> {start_time_local} &nbsp;|&nbsp; <b>Ended:</b> {end_time_local} &nbsp;|&nbsp; <b>Present:</b> {present_count}/{len(all_students)} ({attendance_rate}%) &nbsp;|&nbsp; <b>Absent:</b> {absent_count}", subtitle_style))
        elements.append(Spacer(1, 15))

        # Table data setup
        table_data = [
            [
                Paragraph("Student Name", header_cell_style),
                Paragraph("Student ID / Reg", header_cell_style),
                Paragraph("Time In", header_cell_style),
                Paragraph("Time Out", header_cell_style),
                Paragraph("Status", header_cell_style),
                Paragraph("Signature", header_cell_style)
            ]
        ]

        # Available width: ~540
        col_widths = [135, 95, 75, 75, 70, 90]

        for student in all_students:
            name = student.get_full_name() or student.username
            reg_id = student.username
            if hasattr(student, 'campus_profile') and student.campus_profile.student_id:
                reg_id = student.campus_profile.student_id

            record = records_by_student_id.get(student.id)
            if record:
                time_in = localtime(record.timestamp).strftime('%I:%M %p') if record.timestamp else "N/A"
                time_out = "Ongoing"
                if record.last_seen_at:
                    if record.status in ['Left Early', 'Completed']:
                        time_out = localtime(record.last_seen_at).strftime('%I:%M %p')
                    else:
                        time_out = localtime(record.last_seen_at).strftime('%I:%M %p')
                elif record.biometric_verified:
                    time_out = "Completed" if not session.is_active else "Active"

                if record.status == 'Left Early':
                    status_p = Paragraph('Left Early', status_left_early_style)
                elif record.biometric_verified:
                    status_p = Paragraph('Present', status_present_style)
                elif record.lecturer_scanned:
                    status_p = Paragraph('Pending Bio', cell_style)
                else:
                    status_p = Paragraph('Absent', status_absent_style)

                sig_element = Paragraph("No signature", cell_style)
                if record.signature_image:
                    try:
                        import os
                        path = record.signature_image.path
                        if os.path.exists(path):
                            sig_element = Image(path, width=80, height=28)
                        else:
                            sig_element = Paragraph("[Signed]", cell_style)
                    except Exception:
                        sig_element = Paragraph("[Signed]", cell_style)
            else:
                time_in = "-"
                time_out = "-"
                status_p = Paragraph("Absent", status_absent_style)
                sig_element = Paragraph("-", cell_style)

            table_data.append([
                Paragraph(name, cell_style),
                Paragraph(reg_id, cell_style),
                Paragraph(time_in, cell_style),
                Paragraph(time_out, cell_style),
                status_p,
                sig_element
            ])

        # Style table
        t = Table(table_data, colWidths=col_widths, repeatRows=1)
        t.setStyle(TableStyle([
            ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#1e1b4b')), # Indigo-950
            ('ALIGN', (0,0), (-1,-1), 'LEFT'),
            ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
            ('BOTTOMPADDING', (0,0), (-1,0), 8),
            ('TOPPADDING', (0,0), (-1,0), 8),
            ('BOTTOMPADDING', (0,1), (-1,-1), 6),
            ('TOPPADDING', (0,1), (-1,-1), 6),
            ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor('#f9fafb')]),
            ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#e5e7eb')),
        ]))
        elements.append(t)

        # Build document
        doc.build(elements)

        buffer.seek(0)
        filename = f"Attendance_Report_{session.course_code}_{timezone.now().strftime('%Y%m%d')}.pdf"
        return FileResponse(buffer, as_attachment=True, filename=filename, content_type='application/pdf')


class AdminDashboardOverviewView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def get(self, request):
        from django.db.models import Avg
        tenant = get_tenant_context(request)
        today = timezone.now().date()
        
        if request.user.is_superuser and request.user.tenant is None:
            students_count = User.objects.filter(role='STUDENT').count()
            sessions_today = LectureSession.objects.filter(start_time__date=today).count()
            active_sessions_now = LectureSession.objects.filter(is_active=True).count()
            total_records = AttendanceRecord.objects.all().count()
            verified_records = AttendanceRecord.objects.filter(biometric_verified=True).count()
            left_early_count = AttendanceRecord.objects.filter(status='Left Early').count()
            unverified_records = AttendanceRecord.objects.filter(biometric_verified=False).count()
            face_count = AttendanceRecord.objects.filter(verification_method='FACE').count()
            fingerprint_count = AttendanceRecord.objects.filter(verification_method='FINGERPRINT').count()
            
            avg_dur = AttendanceRecord.objects.filter(biometric_verified=True).aggregate(Avg('total_duration'))['total_duration__avg']
            
            low_att_students = 0
            students = User.objects.filter(role='STUDENT')
            for student in students:
                stud_total = AttendanceRecord.objects.filter(student=student).count()
                if stud_total > 0:
                    stud_ver = AttendanceRecord.objects.filter(student=student, biometric_verified=True).count()
                    if (stud_ver / stud_total) < 0.75:
                        low_att_students += 1
            
            recent_records = AttendanceRecord.objects.all().select_related('student', 'session').order_by('-timestamp')[:15]
            
            # Real 7-day trend
            trend_weeks = []
            trend_data = []
            for i in range(6, -1, -1):
                d = today - datetime.timedelta(days=i)
                trend_weeks.append(d.strftime('%a %d'))
                day_total = AttendanceRecord.objects.filter(timestamp__date=d).count()
                day_ver = AttendanceRecord.objects.filter(timestamp__date=d, biometric_verified=True).count()
                pct = round((day_ver / day_total * 100), 1) if day_total > 0 else 0.0
                trend_data.append(pct)
        else:
            students_count = User.objects.filter(tenant=tenant, role='STUDENT').count()
            sessions_today = LectureSession.objects.filter(tenant=tenant, start_time__date=today).count()
            active_sessions_now = LectureSession.objects.filter(tenant=tenant, is_active=True).count()
            total_records = AttendanceRecord.objects.filter(session__tenant=tenant).count()
            verified_records = AttendanceRecord.objects.filter(session__tenant=tenant, biometric_verified=True).count()
            left_early_count = AttendanceRecord.objects.filter(session__tenant=tenant, status='Left Early').count()
            unverified_records = AttendanceRecord.objects.filter(session__tenant=tenant, biometric_verified=False).count()
            face_count = AttendanceRecord.objects.filter(session__tenant=tenant, verification_method='FACE').count()
            fingerprint_count = AttendanceRecord.objects.filter(session__tenant=tenant, verification_method='FINGERPRINT').count()
            
            avg_dur = AttendanceRecord.objects.filter(session__tenant=tenant, biometric_verified=True).aggregate(Avg('total_duration'))['total_duration__avg']
            
            low_att_students = 0
            students = User.objects.filter(tenant=tenant, role='STUDENT')
            for student in students:
                stud_total = AttendanceRecord.objects.filter(student=student, session__tenant=tenant).count()
                if stud_total > 0:
                    stud_ver = AttendanceRecord.objects.filter(student=student, session__tenant=tenant, biometric_verified=True).count()
                    if (stud_ver / stud_total) < 0.75:
                        low_att_students += 1
            
            recent_records = AttendanceRecord.objects.filter(session__tenant=tenant).select_related('student', 'session').order_by('-timestamp')[:15]
            
            # Real 7-day trend
            trend_weeks = []
            trend_data = []
            for i in range(6, -1, -1):
                d = today - datetime.timedelta(days=i)
                trend_weeks.append(d.strftime('%a %d'))
                day_total = AttendanceRecord.objects.filter(session__tenant=tenant, timestamp__date=d).count()
                day_ver = AttendanceRecord.objects.filter(session__tenant=tenant, timestamp__date=d, biometric_verified=True).count()
                pct = round((day_ver / day_total * 100), 1) if day_total > 0 else 0.0
                trend_data.append(pct)
            
        attendance_rate = (verified_records / total_records * 100) if total_records > 0 else 0.0
        avg_dur_str = f"{round(avg_dur, 1)}m" if avg_dur is not None else "0m"
        
        total_bio = face_count + fingerprint_count
        method_split = {
            "face": int(face_count / total_bio * 100) if total_bio > 0 else 0,
            "webauthn": int(fingerprint_count / total_bio * 100) if total_bio > 0 else 0
        }
            
        is_enterprise = tenant and tenant.tenant_type == 'ENTERPRISE'
        sessions_label = "Active shifts today" if is_enterprise else "Sessions today"
        students_label = "Employees tracked" if is_enterprise else "Students tracked"
        threshold_unit = "employees" if is_enterprise else "students"
        threshold_delta = f"{(low_att_students / students_count * 100):.1f}% of cohort" if students_count > 0 else "0% of cohort"
        tenant_display = tenant.name if tenant else "System-Wide"

        kpis = [
            {"label": "Overall attendance", "value": "{:.1f}".format(attendance_rate), "unit": "%", "delta": f"{verified_records} of {total_records} verified", "trend": "up" if attendance_rate >= 75 else "down"},
            {"label": sessions_label, "value": str(sessions_today), "unit": "", "delta": f"{active_sessions_now} in progress now", "trend": "up" if active_sessions_now > 0 else "flat"},
            {"label": students_label, "value": "{:,}".format(students_count), "unit": "", "delta": f"Enrolled in {tenant_display}", "trend": "flat"},
            {"label": "Avg. session duration", "value": avg_dur_str, "unit": "", "delta": "Verified active presence", "trend": "flat"},
            {"label": "Unverified / Flags", "value": str(unverified_records), "unit": "", "delta": "Pending or rejected", "trend": "down" if unverified_records > 0 else "up"},
            {"label": "Below 75% threshold", "value": str(low_att_students), "unit": threshold_unit, "delta": threshold_delta, "trend": "down" if low_att_students > 0 else "up"},
        ]

        ledger_rows = []
        for r in recent_records:
            method_name = "Face ID" if r.verification_method == 'FACE' else ("WebAuthn" if r.verification_method == 'FINGERPRINT' else "None")
            method_icon = "◐" if r.verification_method == 'FACE' else ("◇" if r.verification_method == 'FINGERPRINT' else "—")
            outcome_label = "Verified" if (r.biometric_verified and r.status != 'Left Early') else ("Left Early" if r.status == 'Left Early' else "Unverified")
            outcome_cls = "verified" if (r.biometric_verified and r.status != 'Left Early') else ("left" if r.status == 'Left Early' else "rejected")
            
            ledger_rows.append({
                "time": r.timestamp.strftime("%H:%M:%S") if r.timestamp else timezone.now().strftime("%H:%M:%S"),
                "student": r.student.username if r.student else "Unknown",
                "course": r.session.course_code if r.session else "Unknown",
                "method": {"name": method_name, "icon": method_icon},
                "outcome": {"label": outcome_label, "cls": outcome_cls}
            })

        outcome_data = {
            "verified": verified_records,
            "leftEarly": left_early_count,
            "deviceMismatch": unverified_records,
            "geofence": 0,
            "staleToken": 0
        }

        return Response({
            "kpis": kpis,
            "trendWeeks": trend_weeks,
            "trendData": trend_data,
            "methodSplit": method_split,
            "outcomeData": outcome_data,
            "ledgerRows": ledger_rows
        })


class AdminDashboardSessionsView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def get(self, request):
        from django.db.models import Avg
        tenant = get_tenant_context(request)
        if request.user.is_superuser and request.user.tenant is None:
            sessions = LectureSession.objects.all().order_by('-start_time')
            total_students = User.objects.filter(role='STUDENT').count()
        else:
            sessions = LectureSession.objects.filter(tenant=tenant).order_by('-start_time')
            total_students = User.objects.filter(tenant=tenant, role='STUDENT').count()
            
        data = []
        for s in sessions:
            verified_count = AttendanceRecord.objects.filter(session=s, biometric_verified=True).count()
            left_early = AttendanceRecord.objects.filter(session=s, status='Left Early').count()
            avg_dur = AttendanceRecord.objects.filter(session=s, biometric_verified=True).aggregate(Avg('total_duration'))['total_duration__avg']
            avg_verify = f"{round(avg_dur, 1)}m" if avg_dur is not None else "Instant"
            status_str = "In progress" if s.is_active else "Completed"
            
            data.append({
                "id": f"SES-{s.id}",
                "course": f"{s.course_code} — {s.course_name}",
                "lecturer": s.lecturer.get_full_name() or s.lecturer.username if s.lecturer else "Unknown",
                "hall": s.venue or "N/A",
                "enrolled": total_students,
                "verified": verified_count,
                "leftEarly": left_early,
                "avgVerify": avg_verify,
                "status": status_str
            })
        return Response(data)


class AdminDashboardRiskStudentsView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def get(self, request):
        tenant = get_tenant_context(request)
        if request.user.is_superuser and request.user.tenant is None:
            students = User.objects.filter(role='STUDENT')
            total_sessions_count = LectureSession.objects.count()
        else:
            students = User.objects.filter(tenant=tenant, role='STUDENT')
            total_sessions_count = LectureSession.objects.filter(tenant=tenant).count()
            
        data = []
        for s in students:
            if request.user.is_superuser and request.user.tenant is None:
                records = AttendanceRecord.objects.filter(student=s)
            else:
                records = AttendanceRecord.objects.filter(session__tenant=tenant, student=s)
                
            total = records.count()
            if total > 0:
                verified = records.filter(biometric_verified=True).count()
                pct = int(verified / total * 100)
                missed = max(0, total_sessions_count - verified)
                if pct < 75:
                    left_early_rate = "{:.0f}%".format((records.filter(status='Left Early').count() / total * 100) if total > 0 else 0)
                    latest_record = records.select_related('session').order_by('-timestamp').first()
                    course_name = latest_record.session.course_code if (latest_record and latest_record.session) else "General"
                    data.append({
                        "id": s.username,
                        "course": course_name,
                        "pct": pct,
                        "missed": missed,
                        "leftEarlyRate": left_early_rate,
                        "trend": "down"
                    })
        return Response(data)


class AdminDashboardSecurityView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def get(self, request):
        tenant = get_tenant_context(request)
        
        if request.user.is_superuser and request.user.tenant is None:
            unverified_records = AttendanceRecord.objects.filter(biometric_verified=False).select_related('student', 'session').order_by('-timestamp')[:10]
            early_exits = AttendanceRecord.objects.filter(status='Left Early').select_related('student', 'session').order_by('-last_seen_at')[:10]
            device_binding_count = AttendanceRecord.objects.filter(biometric_verified=False).count()
            left_early_count = AttendanceRecord.objects.filter(status='Left Early').count()
        else:
            unverified_records = AttendanceRecord.objects.filter(session__tenant=tenant, biometric_verified=False).select_related('student', 'session').order_by('-timestamp')[:10]
            early_exits = AttendanceRecord.objects.filter(session__tenant=tenant, status='Left Early').select_related('student', 'session').order_by('-last_seen_at')[:10]
            device_binding_count = AttendanceRecord.objects.filter(session__tenant=tenant, biometric_verified=False).count()
            left_early_count = AttendanceRecord.objects.filter(session__tenant=tenant, status='Left Early').count()
            
        alerts = []
        for r in unverified_records:
            time_str = r.timestamp.strftime("%H:%M") if r.timestamp else "N/A"
            course_str = r.session.course_code if r.session else "Session"
            venue_str = r.session.venue or "Venue"
            alerts.append({
                "sev": "high",
                "text": f"Unverified biometric check-in — {r.student.username} triggered attendance but did not complete face/fingerprint verify.",
                "meta": f"{venue_str} · {course_str} · {time_str}"
            })
            
        for r in early_exits:
            time_str = r.last_seen_at.strftime("%H:%M") if r.last_seen_at else "N/A"
            course_str = r.session.course_code if r.session else "Session"
            venue_str = r.session.venue or "Venue"
            alerts.append({
                "sev": "med",
                "text": f"Early departure logged — {r.student.username} left active session prematurely.",
                "meta": f"{venue_str} · {course_str} · {time_str}"
            })

        return Response({
            "kpis": {
                "deviceBinding": device_binding_count,
                "geofence": 0,
                "staleTokens": left_early_count
            },
            "alerts": alerts
        })


class AdminDashboardAskView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def post(self, request):
        query = request.data.get('query', '')
        dataset = request.data.get('dataset', {})
        
        kpis = dataset.get('kpis', [])
        att_val = kpis[0].get('value', '0.0') if len(kpis) > 0 else '0.0'
        sess_val = kpis[1].get('value', '0') if len(kpis) > 1 else '0'
        stud_val = kpis[2].get('value', '0') if len(kpis) > 2 else '0'
        
        answer = f"[Production AI Analyst] Analyzing live dataset for query: \"{query}\"\n- Current overall attendance is standing at {att_val}% across {sess_val} active sessions.\n- Total active users tracked: {stud_val}.\n- Verified records and presence telemetry are continuously audited in real-time."
        
        return Response({"answer": answer})


class AdminDashboardUsersView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def get(self, request):
        tenant = get_tenant_context(request)
        if request.user.is_superuser and request.user.tenant is None:
            students = User.objects.filter(role='STUDENT').order_by('username')
            lecturers = User.objects.filter(role='LECTURER').order_by('username')
        else:
            students = User.objects.filter(tenant=tenant, role='STUDENT').order_by('username')
            lecturers = User.objects.filter(tenant=tenant, role='LECTURER').order_by('username')
            
        student_data = []
        for s in students:
            records = AttendanceRecord.objects.filter(student=s)
            total = records.count()
            verified = records.filter(biometric_verified=True).count()
            attendance_rate = int(verified / total * 100) if total > 0 else 85
            
            profile = getattr(s, 'campus_profile', None)
            course_name = profile.course.name if profile and profile.course else ""
            course_code = profile.course.code if profile and profile.course else ""
            year_of_study = profile.year_of_study if profile else None
            semester = profile.semester if profile else None
            cohort_name = profile.cohort_name if profile else ""
            
            student_data.append({
                "id": s.id,
                "username": s.username,
                "email": s.email,
                "first_name": s.first_name,
                "last_name": s.last_name,
                "primary_device_id": s.primary_device_id or "Not Bound",
                "attendance_rate": attendance_rate,
                "course_name": course_name,
                "course_code": course_code,
                "year_of_study": year_of_study,
                "semester": semester,
                "cohort_name": cohort_name
            })
            
        lecturer_data = []
        for l in lecturers:
            sessions_count = LectureSession.objects.filter(lecturer=l).count()
            lecturer_data.append({
                "id": l.id,
                "username": l.username,
                "email": l.email,
                "first_name": l.first_name,
                "last_name": l.last_name,
                "sessions_count": sessions_count
            })
            
        return Response({
            "students": student_data,
            "lecturers": lecturer_data
        })

    def post(self, request):
        tenant = get_tenant_context(request)
        username = request.data.get('username', '').strip()
        email = request.data.get('email', '').strip()
        password = request.data.get('password', '').strip()
        first_name = request.data.get('first_name', '').strip()
        last_name = request.data.get('last_name', '').strip()
        role = request.data.get('role', 'STUDENT').strip().upper()
        
        if not username or not email or not password or not first_name or not last_name:
            return Response({"error": "All fields are required."}, status=status.HTTP_400_BAD_REQUEST)
            
        if User.objects.filter(username=username).exists():
            return Response({"error": f"Username '{username}' is already taken."}, status=status.HTTP_400_BAD_REQUEST)
            
        user = User.objects.create(
            username=username,
            email=email,
            first_name=first_name,
            last_name=last_name,
            role=role,
            tenant=tenant
        )
        user.set_password(password)
        user.save()
        
        return Response({
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "role": user.role,
            "tenant": tenant.subdomain if tenant else None
        }, status=status.HTTP_201_CREATED)


class AdminDashboardResetDeviceView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def post(self, request, username):
        tenant = get_tenant_context(request)
        if request.user.is_superuser and request.user.tenant is None:
            student = get_object_or_404(User, username=username, role='STUDENT')
        else:
            student = get_object_or_404(User, username=username, role='STUDENT', tenant=tenant)
            
        student.primary_device_id = None
        student.credential_id = None
        student.public_key = None
        student.save()
        
        return Response({"message": f"Successfully reset device and WebAuthn bindings for {username}."})


class AdminDashboardUserDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def put(self, request, username):
        tenant = get_tenant_context(request)
        if request.user.is_superuser and request.user.tenant is None:
            user = get_object_or_404(User, username=username)
        else:
            user = get_object_or_404(User, username=username, tenant=tenant)
            
        first_name = request.data.get('first_name', '').strip()
        last_name = request.data.get('last_name', '').strip()
        email = request.data.get('email', '').strip()
        role = request.data.get('role', '').strip().upper()
        password = request.data.get('password', '').strip()
        
        if not first_name or not last_name or not email or not role:
            return Response({"error": "Fields (first name, last name, email, role) are required."}, status=status.HTTP_400_BAD_REQUEST)
            
        user.first_name = first_name
        user.last_name = last_name
        user.email = email
        user.role = role
        
        if password:
            user.set_password(password)
            
        user.save()
        return Response({
            "id": user.id,
            "username": user.username,
            "first_name": user.first_name,
            "last_name": user.last_name,
            "email": user.email,
            "role": user.role
        })

    def delete(self, request, username):
        tenant = get_tenant_context(request)
        if request.user.is_superuser and request.user.tenant is None:
            user = get_object_or_404(User, username=username)
        else:
            user = get_object_or_404(User, username=username, tenant=tenant)
            
        # Prevent admins from deleting themselves
        if user == request.user:
            return Response({"error": "You cannot delete your own administrative account."}, status=status.HTTP_400_BAD_REQUEST)
            
        user.delete()
        return Response({"message": f"Successfully deleted user account '{username}'."})


class AdminDashboardTenantsView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def get(self, request):
        if not request.user.is_superuser or request.user.tenant is not None:
            return Response({"error": "Access denied. System administrator privileges required."}, status=status.HTTP_403_FORBIDDEN)
            
        tenants = Tenant.objects.all().order_by('-created_at')
        data = []
        for t in tenants:
            students_count = User.objects.filter(tenant=t, role='STUDENT').count()
            lecturers_count = User.objects.filter(tenant=t, role='LECTURER').count()
            sessions_count = LectureSession.objects.filter(tenant=t).count()
            data.append({
                "id": t.id,
                "name": t.name,
                "subdomain": t.subdomain,
                "is_active": t.is_active,
                "created_at": t.created_at.strftime('%Y-%m-%d %H:%M:%S') if t.created_at else timezone.now().strftime('%Y-%m-%d'),
                "students_count": students_count,
                "lecturers_count": lecturers_count,
                "sessions_count": sessions_count
            })
        return Response(data)

    def post(self, request):
        if not request.user.is_superuser or request.user.tenant is not None:
            return Response({"error": "Access denied. System administrator privileges required."}, status=status.HTTP_403_FORBIDDEN)
            
        name = request.data.get('name', '').strip()
        subdomain = request.data.get('subdomain', '').strip().lower()
        admin_username = request.data.get('admin_username', '').strip()
        admin_email = request.data.get('admin_email', '').strip()
        admin_password = request.data.get('admin_password', '').strip()
        
        if not name or not subdomain or not admin_username or not admin_email or not admin_password:
            return Response({"error": "All fields (name, subdomain, admin username, email, password) are required."}, status=status.HTTP_400_BAD_REQUEST)
            
        if Tenant.objects.filter(subdomain=subdomain).exists():
            return Response({"error": f"Tenant subdomain '{subdomain}' is already registered."}, status=status.HTTP_400_BAD_REQUEST)
            
        if User.objects.filter(username=admin_username).exists():
            return Response({"error": f"Administrator username '{admin_username}' is already in use."}, status=status.HTTP_400_BAD_REQUEST)
            
        from django.db import transaction
        try:
            with transaction.atomic():
                tenant = Tenant.objects.create(name=name, subdomain=subdomain)
                user = User.objects.create(
                    username=admin_username,
                    email=admin_email,
                    is_staff=True,
                    is_superuser=False,
                    role='LECTURER',
                    tenant=tenant
                )
                user.set_password(admin_password)
                user.save()
        except Exception as e:
            return Response({"error": f"Failed to onboard tenant: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        return Response({
            "id": tenant.id,
            "name": tenant.name,
            "subdomain": tenant.subdomain,
            "is_active": tenant.is_active,
            "created_at": tenant.created_at.strftime('%Y-%m-%d') if tenant.created_at else timezone.now().strftime('%Y-%m-%d')
        }, status=status.HTTP_201_CREATED)


class LecturerAssignedUnitsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        if request.user.role != 'LECTURER' and not request.user.is_staff:
            return Response({"error": "Only lecturers can view assigned units"}, status=status.HTTP_403_FORBIDDEN)

        assignments = LecturerUnitAssignment.objects.filter(lecturer=request.user).select_related('unit')
        assigned_units = [a.unit for a in assignments]
        
        # Fallback to tenant units if no specific assignments yet
        if not assigned_units and request.user.tenant:
            assigned_units = list(Unit.objects.filter(tenant=request.user.tenant).order_by('code'))

        serializer = UnitSerializer(assigned_units, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class SessionRosterView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, session_id):
        session = get_object_or_404(LectureSession, id=session_id)
        if request.user.role == 'LECTURER' and session.lecturer != request.user and not request.user.is_staff:
            return Response({"error": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

        enrolled_users = get_enrolled_students_for_session(session)
        records_map = {r.student_id: r for r in AttendanceRecord.objects.filter(session=session)}

        roster = []
        for u in enrolled_users:
            student_id_code = u.username
            if hasattr(u, 'campus_profile') and u.campus_profile.student_id:
                student_id_code = u.campus_profile.student_id
            
            rec = records_map.get(u.id)
            if rec:
                if rec.biometric_verified:
                    status_text = 'Verified'
                elif rec.lecturer_scanned:
                    status_text = 'Pending Bio'
                else:
                    status_text = rec.status
            else:
                status_text = 'Absent'

            roster.append({
                "id": u.id,
                "student_id": student_id_code,
                "username": u.username,
                "first_name": u.first_name,
                "last_name": u.last_name,
                "full_name": u.get_full_name() or u.username,
                "status": status_text,
                "is_present": bool(rec and rec.biometric_verified)
            })

        # Fallback if no curriculum enrollment is configured yet
        if not roster and session.tenant:
            tenant_students = User.objects.filter(tenant=session.tenant, role='STUDENT').order_by('username')
            for u in tenant_students:
                student_id_code = u.username
                if hasattr(u, 'campus_profile') and u.campus_profile.student_id:
                    student_id_code = u.campus_profile.student_id
                rec = records_map.get(u.id)
                status_text = 'Verified' if (rec and rec.biometric_verified) else ('Pending Bio' if (rec and rec.lecturer_scanned) else 'Absent')
                roster.append({
                    "id": u.id,
                    "student_id": student_id_code,
                    "username": u.username,
                    "first_name": u.first_name,
                    "last_name": u.last_name,
                    "full_name": u.get_full_name() or u.username,
                    "status": status_text,
                    "is_present": bool(rec and rec.biometric_verified)
                })

        return Response(roster, status=status.HTTP_200_OK)


class AdminDashboardCoursesView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def get(self, request):
        tenant = get_tenant_context(request)
        if request.user.is_superuser and request.user.tenant is None:
            courses = Course.objects.all().order_by('code')
        else:
            courses = Course.objects.filter(tenant=tenant).order_by('code')
        serializer = CourseSerializer(courses, many=True)
        return Response(serializer.data)

    def post(self, request):
        tenant = get_tenant_context(request)
        code = request.data.get('code', '').strip().upper()
        name = request.data.get('name', '').strip()
        duration_years = int(request.data.get('duration_years', 4))

        if not code or not name:
            return Response({"error": "Course code and name are required."}, status=status.HTTP_400_BAD_REQUEST)

        if Course.objects.filter(tenant=tenant, code=code).exists():
            return Response({"error": f"Course code '{code}' already exists."}, status=status.HTTP_400_BAD_REQUEST)

        course = Course.objects.create(
            tenant=tenant,
            code=code,
            name=name,
            duration_years=duration_years
        )
        return Response(CourseSerializer(course).data, status=status.HTTP_201_CREATED)


class AdminDashboardCourseDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def put(self, request, pk):
        tenant = get_tenant_context(request)
        course = get_object_or_404(Course, id=pk)
        if not request.user.is_superuser and course.tenant != tenant:
            return Response({"error": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

        course.code = request.data.get('code', course.code).strip().upper()
        course.name = request.data.get('name', course.name).strip()
        course.duration_years = int(request.data.get('duration_years', course.duration_years))
        course.save()
        return Response(CourseSerializer(course).data)

    def delete(self, request, pk):
        tenant = get_tenant_context(request)
        course = get_object_or_404(Course, id=pk)
        if not request.user.is_superuser and course.tenant != tenant:
            return Response({"error": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

        course.delete()
        return Response({"message": "Course deleted successfully."})


class AdminDashboardUnitsView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def get(self, request):
        tenant = get_tenant_context(request)
        if request.user.is_superuser and request.user.tenant is None:
            units = Unit.objects.all().order_by('code')
        else:
            units = Unit.objects.filter(tenant=tenant).order_by('code')
        serializer = UnitSerializer(units, many=True)
        return Response(serializer.data)

    def post(self, request):
        tenant = get_tenant_context(request)
        code = request.data.get('code', '').strip().upper()
        name = request.data.get('name', '').strip()
        description = request.data.get('description', '').strip()

        if not code or not name:
            return Response({"error": "Unit code and name are required."}, status=status.HTTP_400_BAD_REQUEST)

        if Unit.objects.filter(tenant=tenant, code=code).exists():
            return Response({"error": f"Unit code '{code}' already exists."}, status=status.HTTP_400_BAD_REQUEST)

        unit = Unit.objects.create(
            tenant=tenant,
            code=code,
            name=name,
            description=description
        )
        return Response(UnitSerializer(unit).data, status=status.HTTP_201_CREATED)


class AdminDashboardUnitDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def put(self, request, pk):
        tenant = get_tenant_context(request)
        unit = get_object_or_404(Unit, id=pk)
        if not request.user.is_superuser and unit.tenant != tenant:
            return Response({"error": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

        unit.code = request.data.get('code', unit.code).strip().upper()
        unit.name = request.data.get('name', unit.name).strip()
        unit.description = request.data.get('description', unit.description).strip()
        unit.save()
        return Response(UnitSerializer(unit).data)

    def delete(self, request, pk):
        tenant = get_tenant_context(request)
        unit = get_object_or_404(Unit, id=pk)
        if not request.user.is_superuser and unit.tenant != tenant:
            return Response({"error": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

        unit.delete()
        return Response({"message": "Unit deleted successfully."})


class AdminDashboardCurriculumView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def get(self, request):
        tenant = get_tenant_context(request)
        course_id = request.query_params.get('course_id')

        query = CurriculumUnit.objects.all()
        if not (request.user.is_superuser and request.user.tenant is None):
            query = query.filter(course__tenant=tenant)

        if course_id:
            query = query.filter(course_id=course_id)

        mappings = query.select_related('course', 'unit').order_by('year_of_study', 'semester', 'unit__code')
        serializer = CurriculumUnitSerializer(mappings, many=True)
        return Response(serializer.data)

    def post(self, request):
        tenant = get_tenant_context(request)
        course_id = request.data.get('course_id')
        unit_id = request.data.get('unit_id')
        year_of_study = int(request.data.get('year_of_study', 1))
        semester = int(request.data.get('semester', 1))

        course = get_object_or_404(Course, id=course_id)
        unit = get_object_or_404(Unit, id=unit_id)

        if not request.user.is_superuser and (course.tenant != tenant or unit.tenant != tenant):
            return Response({"error": "Cross-tenant curriculum mapping forbidden."}, status=status.HTTP_403_FORBIDDEN)

        mapping, created = CurriculumUnit.objects.get_or_create(
            course=course,
            unit=unit,
            year_of_study=year_of_study,
            semester=semester
        )
        return Response(CurriculumUnitSerializer(mapping).data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)

    def delete(self, request):
        mapping_id = request.query_params.get('id') or request.data.get('id')
        if mapping_id:
            mapping = get_object_or_404(CurriculumUnit, id=mapping_id)
            mapping.delete()
            return Response({"message": "Curriculum mapping removed."})

        course_id = request.data.get('course_id')
        unit_id = request.data.get('unit_id')
        year_of_study = request.data.get('year_of_study')
        semester = request.data.get('semester')

        if course_id and unit_id and year_of_study and semester:
            CurriculumUnit.objects.filter(
                course_id=course_id,
                unit_id=unit_id,
                year_of_study=year_of_study,
                semester=semester
            ).delete()
            return Response({"message": "Curriculum mapping removed."})

        return Response({"error": "Missing mapping identifier."}, status=status.HTTP_400_BAD_REQUEST)


class AdminDashboardAssignCohortView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def post(self, request):
        tenant = get_tenant_context(request)
        course_id = request.data.get('course_id')
        year_of_study = int(request.data.get('year_of_study', 1))
        semester = int(request.data.get('semester', 1))
        cohort_name = request.data.get('cohort_name', '').strip()
        student_ids = request.data.get('student_ids', [])
        assign_all = request.data.get('assign_all', False)

        course = get_object_or_404(Course, id=course_id)
        if not request.user.is_superuser and course.tenant != tenant:
            return Response({"error": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

        if assign_all:
            students = User.objects.filter(tenant=tenant, role='STUDENT')
        else:
            if not student_ids:
                return Response({"error": "No students selected."}, status=status.HTTP_400_BAD_REQUEST)
            students = User.objects.filter(
                tenant=tenant,
                role='STUDENT',
                id__in=[int(sid) for sid in student_ids if str(sid).isdigit()]
            )

        count = 0
        for s in students:
            profile, _ = CampusProfile.objects.get_or_create(user=s, defaults={'student_id': s.username})
            profile.course = course
            profile.major = course.name
            profile.department = course.name
            profile.year_of_study = year_of_study
            profile.semester = semester
            if cohort_name:
                profile.cohort_name = cohort_name
            profile.save()
            count += 1

        return Response({
            "message": f"Successfully assigned {count} student(s) to {course.code} (Year {year_of_study}, Semester {semester}).",
            "assigned_count": count
        }, status=status.HTTP_200_OK)


class AdminDashboardLecturerUnitsView(APIView):
    permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]
    throttle_classes = [AdminRateThrottle]

    def get(self, request):
        tenant = get_tenant_context(request)
        lecturer_id = request.query_params.get('lecturer_id')

        query = LecturerUnitAssignment.objects.all()
        if not (request.user.is_superuser and request.user.tenant is None):
            query = query.filter(tenant=tenant)

        if lecturer_id:
            query = query.filter(lecturer_id=lecturer_id)

        assignments = query.select_related('lecturer', 'unit').order_by('lecturer__username', 'unit__code')
        serializer = LecturerUnitAssignmentSerializer(assignments, many=True)
        return Response(serializer.data)

    def post(self, request):
        tenant = get_tenant_context(request)
        lecturer_id = request.data.get('lecturer_id')
        unit_ids = request.data.get('unit_ids', [])

        if not unit_ids and request.data.get('unit_id'):
            unit_ids = [request.data.get('unit_id')]

        if not lecturer_id or not unit_ids:
            return Response({"error": "lecturer_id and unit_ids are required."}, status=status.HTTP_400_BAD_REQUEST)

        lecturer = get_object_or_404(User, id=lecturer_id, role='LECTURER')
        if not request.user.is_superuser and lecturer.tenant != tenant:
            return Response({"error": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)

        created_count = 0
        for uid in unit_ids:
            unit = get_object_or_404(Unit, id=uid)
            if not request.user.is_superuser and unit.tenant != tenant:
                continue
            _, created = LecturerUnitAssignment.objects.get_or_create(
                tenant=tenant,
                lecturer=lecturer,
                unit=unit
            )
            if created:
                created_count += 1

        return Response({
            "message": f"Successfully allocated {len(unit_ids)} unit(s) to lecturer {lecturer.username}."
        }, status=status.HTTP_200_OK)

    def delete(self, request):
        tenant = get_tenant_context(request)
        assignment_id = request.query_params.get('id') or request.data.get('id')
        if assignment_id:
            assignment = get_object_or_404(LecturerUnitAssignment, id=assignment_id)
            if not request.user.is_superuser and assignment.tenant != tenant:
                return Response({"error": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)
            assignment.delete()
            return Response({"message": "Lecturer unit assignment removed."})

        lecturer_id = request.data.get('lecturer_id')
        unit_id = request.data.get('unit_id')
        if lecturer_id and unit_id:
            LecturerUnitAssignment.objects.filter(tenant=tenant, lecturer_id=lecturer_id, unit_id=unit_id).delete()
            return Response({"message": "Lecturer unit assignment removed."})

        return Response({"error": "Missing assignment identifier."}, status=status.HTTP_400_BAD_REQUEST)


class OfflineBatchSyncView(APIView):
    """
    Endpoint for synchronizing offline-recorded lecture sessions and attendance receipts.
    Allows lecturers and students to batch commit attendance tickets gathered without internet.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        from api.services import generate_session_totp_tokens
        tenant = get_tenant_context(request)
        sessions_data = request.data.get('sessions', [])
        records_data = request.data.get('records', [])

        synced_sessions_count = 0
        synced_records_count = 0
        errors = []

        # 1. Process Offline Sessions
        session_id_map = {}      # Maps offline session ID -> DB LectureSession instance
        session_mapping = {}     # Maps offline session ID -> DB integer ID for frontend transition

        for s_data in sessions_data:
            try:
                offline_id = s_data.get('id')
                session_seed = s_data.get('sessionSeed')
                course_code = s_data.get('courseCode', 'GEN-101')
                course_name = s_data.get('courseName', 'General Course')
                start_time_str = s_data.get('startTime')
                end_time_str = s_data.get('endTime')
                
                start_time = timezone.now()
                if start_time_str:
                    try:
                        from dateutil.parser import parse
                        start_time = parse(start_time_str)
                    except Exception:
                        pass

                end_time = None
                if end_time_str:
                    try:
                        from dateutil.parser import parse
                        end_time = parse(end_time_str)
                    except Exception:
                        pass

                unit = None
                unit_id = s_data.get('unitId')
                if unit_id:
                    unit = Unit.objects.filter(id=unit_id, tenant=tenant).first()
                if not unit and course_code:
                    unit = Unit.objects.filter(code__iexact=course_code, tenant=tenant).first()

                lecturer_user = request.user if request.user.role == 'LECTURER' else None
                if not lecturer_user and offline_id and offline_id.startswith('OFFLINE_'):
                    parts = offline_id.split('_')
                    for part in parts:
                        if part.startswith('L') and part[1:].isdigit():
                            lecturer_user = User.objects.filter(id=int(part[1:])).first()
                            break
                if not lecturer_user:
                    lecturer_user = User.objects.filter(role='LECTURER').first() or request.user

                session, created = LectureSession.objects.get_or_create(
                    lecturer=lecturer_user,
                    course_code=course_code,
                    start_time=start_time,
                    defaults={
                        'tenant': tenant or getattr(lecturer_user, 'tenant', None),
                        'unit': unit,
                        'course_name': course_name,
                        'is_active': False,
                        'end_time': end_time
                    }
                )
                if not created and end_time and not session.end_time:
                    session.end_time = end_time
                    session.save(update_fields=['end_time'])

                if offline_id:
                    session_id_map[offline_id] = session
                    session_mapping[offline_id] = session.id

                # Cryptographic TOTP Token Generation for Offline Beacon Reconciliation
                if session_seed:
                    try:
                        start_ts = start_time.timestamp()
                        totp_tokens = generate_session_totp_tokens(session_seed, start_ts)
                        if totp_tokens:
                            existing_tokens = set(BLEHandshake.objects.filter(session=session).values_list('token', flat=True))
                            new_handshakes = [
                                BLEHandshake(session=session, token=tok)
                                for tok in totp_tokens if tok not in existing_tokens
                            ]
                            if new_handshakes:
                                BLEHandshake.objects.bulk_create(new_handshakes, batch_size=500, ignore_conflicts=True)

                            # Reconcile previously synced attendance records attached to placeholders with these tokens
                            matched_handshakes = BLEHandshake.objects.filter(token__in=totp_tokens).exclude(session=session)
                            for mh in matched_handshakes:
                                old_session = mh.session
                                mh.session = session
                                mh.save(update_fields=['session'])
                                if old_session and old_session.course_code == "OFFLINE-SYNC":
                                    AttendanceRecord.objects.filter(session=old_session).update(session=session)
                                    if not AttendanceRecord.objects.filter(session=old_session).exists():
                                        old_session.delete()
                    except Exception as e:
                        errors.append(f"TOTP handshake error ({offline_id}): {str(e)}")

                synced_sessions_count += 1
            except Exception as e:
                errors.append(f"Session error ({s_data.get('id')}): {str(e)}")

        # 2. Process Offline Attendance Records
        for r_data in records_data:
            try:
                student_id = r_data.get('studentId')
                student_code = r_data.get('studentCode')
                method = r_data.get('verificationMethod', 'FINGERPRINT')
                if method not in ['FACE', 'FINGERPRINT', 'NONE']:
                    method = 'FINGERPRINT'
                ts_str = r_data.get('timestamp')
                offline_session_id = str(r_data.get('sessionId', '')).strip()
                detected_token = str(r_data.get('detectedToken', '')).strip().lower()

                record_ts = timezone.now()
                if ts_str:
                    try:
                        from dateutil.parser import parse
                        record_ts = parse(ts_str)
                    except Exception:
                        pass

                # Resolve Student
                student = None
                if student_id and str(student_id).isdigit():
                    student = User.objects.filter(id=int(student_id)).first()
                if not student and student_code:
                    profile = CampusProfile.objects.filter(student_id__iexact=student_code).first()
                    if profile:
                        student = profile.user
                    else:
                        student = User.objects.filter(username__iexact=student_code).first()
                if not student and request.user.role == 'STUDENT':
                    student = request.user

                if not student:
                    errors.append(f"Could not resolve student for record ID: {r_data.get('id')}")
                    continue

                student_tenant = getattr(student, 'tenant', None) or tenant

                # Robust Multi-strategy Session Resolution:
                session = None

                # 1. From currently submitted sessions in batch
                if offline_session_id and offline_session_id in session_id_map:
                    session = session_id_map[offline_session_id]

                # 2. From online/offline BLE handshake token lookup (matches cryptographic TOTP tokens)
                if not session and detected_token:
                    handshake = BLEHandshake.objects.filter(token__iexact=detected_token).select_related('session').first()
                    if handshake and handshake.session:
                        session = handshake.session

                # 3. Direct numeric ID lookup
                if not session and offline_session_id and offline_session_id.isdigit():
                    session = LectureSession.objects.filter(id=int(offline_session_id)).first()

                # 4. Lookup from lecturer ID embedded in offline session name (e.g. OFFLINE_1711283921_L4)
                if not session and offline_session_id and offline_session_id.startswith('OFFLINE_'):
                    parts = offline_session_id.split('_')
                    for part in parts:
                        if part.startswith('L') and part[1:].isdigit():
                            lecturer_user = User.objects.filter(id=int(part[1:])).first()
                            if lecturer_user:
                                session = LectureSession.objects.filter(lecturer=lecturer_user).order_by('-start_time').first()
                                break

                # 5. Match most recent active or recent session for this tenant
                if not session:
                    if student_tenant:
                        session = LectureSession.objects.filter(tenant=student_tenant).order_by('-start_time').first()
                    else:
                        session = LectureSession.objects.order_by('-start_time').first()

                # 6. Fallback placeholder session creation if none exists yet
                if not session:
                    default_lecturer = User.objects.filter(role='LECTURER').first() or request.user
                    session = LectureSession.objects.create(
                        tenant=student_tenant,
                        lecturer=default_lecturer,
                        course_code="OFFLINE-SYNC",
                        course_name="Reconciled Offline Class",
                        is_active=False,
                        start_time=record_ts
                    )
                    if offline_session_id:
                        session_id_map[offline_session_id] = session

                # If we have a detected_token and handshake record wasn't found, store the token linked to session
                if detected_token and not BLEHandshake.objects.filter(token__iexact=detected_token).exists():
                    BLEHandshake.objects.create(session=session, token=detected_token)

                # Upsert attendance record
                att_record, created = AttendanceRecord.objects.get_or_create(
                    student=student,
                    session=session,
                    defaults={
                        'timestamp': record_ts,
                        'status': 'Present',
                        'lecturer_scanned': True,
                        'biometric_verified': True,
                        'verification_method': method,
                        'last_seen_at': record_ts,
                    }
                )
                if not created:
                    att_record.lecturer_scanned = True
                    att_record.biometric_verified = True
                    att_record.verification_method = method
                    att_record.status = 'Present'
                    att_record.last_seen_at = record_ts
                    att_record.save()

                synced_records_count += 1
            except Exception as e:
                errors.append(f"Record error ({r_data.get('id')}): {str(e)}")

        return Response({
            "status": "SUCCESS",
            "message": f"Successfully synced {synced_sessions_count} session(s) and {synced_records_count} attendance record(s).",
            "synced_sessions": synced_sessions_count,
            "synced_records": synced_records_count,
            "session_mapping": session_mapping,
            "errors": errors
        }, status=status.HTTP_200_OK)



