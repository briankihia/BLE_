from rest_framework import serializers
from .models import User, LectureSession, AttendanceRecord, CampusProfile, EnterpriseProfile

class CampusProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = CampusProfile
        fields = ['student_id', 'department', 'major', 'year_of_study']

class EnterpriseProfileSerializer(serializers.ModelSerializer):
    manager_username = serializers.CharField(source='manager.username', read_only=True)

    class Meta:
        model = EnterpriseProfile
        fields = ['employee_id', 'department', 'job_title', 'date_joined', 'manager', 'manager_username']

class UserSerializer(serializers.ModelSerializer):
    profile_data = serializers.SerializerMethodField()
    tenant_type = serializers.CharField(source='tenant.tenant_type', read_only=True)
    tenant_name = serializers.CharField(source='tenant.name', read_only=True)

    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'role', 'primary_device_id', 'tenant_type', 'tenant_name', 'profile_data']

    def get_profile_data(self, obj):
        if not obj.tenant:
            return None
        if obj.tenant.tenant_type == 'CAMPUS':
            profile = getattr(obj, 'campus_profile', None)
            if profile:
                return CampusProfileSerializer(profile).data
        elif obj.tenant.tenant_type == 'ENTERPRISE':
            profile = getattr(obj, 'enterprise_profile', None)
            if profile:
                return EnterpriseProfileSerializer(profile).data
        return None

class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)

    class Meta:
        model = User
        fields = ['username', 'password', 'email', 'role', 'primary_device_id']

    def create(self, validated_data):
        user = User.objects.create_user(
            username=validated_data['username'],
            password=validated_data['password'],
            email=validated_data.get('email', ''),
            role=validated_data.get('role', 'STUDENT'),
            primary_device_id=validated_data.get('primary_device_id', None)
        )
        return user

class LectureSessionSerializer(serializers.ModelSerializer):
    lecturer_username = serializers.CharField(source='lecturer.username', read_only=True)

    class Meta:
        model = LectureSession
        fields = ['id', 'lecturer', 'lecturer_username', 'course_code', 'course_name', 'venue', 'is_active', 'start_time', 'end_time', 'latitude', 'longitude']
        read_only_fields = ['lecturer', 'start_time', 'end_time']

class LectureSessionDetailSerializer(LectureSessionSerializer):
    attendance_records = serializers.SerializerMethodField()

    class Meta(LectureSessionSerializer.Meta):
        fields = LectureSessionSerializer.Meta.fields + ['attendance_records']

    def get_attendance_records(self, obj):
        records = AttendanceRecord.objects.filter(session=obj)
        return AttendanceRecordSerializer(records, many=True).data

class AttendanceRecordSerializer(serializers.ModelSerializer):
    student_username = serializers.CharField(source='student.username', read_only=True)

    class Meta:
        model = AttendanceRecord
        fields = ['id', 'student', 'student_username', 'session', 'lecturer_scanned', 'biometric_verified', 'status', 'timestamp', 'last_seen_at', 'signature_image']
        read_only_fields = ['student', 'timestamp']


class StudentAttendanceRecordSerializer(serializers.ModelSerializer):
    course_code = serializers.CharField(source='session.course_code', read_only=True)
    course_name = serializers.CharField(source='session.course_name', read_only=True)
    venue = serializers.CharField(source='session.venue', read_only=True)
    lecturer_name = serializers.SerializerMethodField()
    start_time = serializers.DateTimeField(source='session.start_time', read_only=True)

    class Meta:
        model = AttendanceRecord
        fields = [
            'id', 'session', 'course_code', 'course_name', 'venue', 
            'lecturer_name', 'start_time', 'lecturer_scanned', 
            'biometric_verified', 'status', 'total_duration', 'timestamp', 'signature_image'
        ]

    def get_lecturer_name(self, obj):
        lecturer = obj.session.lecturer
        return lecturer.get_full_name() or lecturer.username

