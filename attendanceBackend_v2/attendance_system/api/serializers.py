from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from .models import User, LectureSession, AttendanceRecord, CampusProfile, EnterpriseProfile, Course, Unit, CurriculumUnit, LecturerUnitAssignment

def get_user_profile_data(user):
    profile_data = None
    tenant_type = 'CAMPUS'
    if user.tenant:
        tenant_type = user.tenant.tenant_type
        if tenant_type == 'CAMPUS':
            profile = getattr(user, 'campus_profile', None)
            if profile:
                profile_data = {
                    "student_id": profile.student_id,
                    "department": profile.department,
                    "major": profile.major,
                    "year_of_study": profile.year_of_study,
                }
        elif tenant_type == 'ENTERPRISE':
            profile = getattr(user, 'enterprise_profile', None)
            if profile:
                profile_data = {
                    "employee_id": profile.employee_id,
                    "department": profile.department,
                    "job_title": profile.job_title,
                    "date_joined": profile.date_joined.strftime('%Y-%m-%d') if profile.date_joined else None,
                    "manager_id": profile.manager.id if profile.manager else None,
                    "manager_username": profile.manager.username if profile.manager else None,
                }

    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "role": user.role,
        "is_staff": user.is_staff,
        "is_superuser": user.is_superuser and user.tenant is None,
        "tenant_name": user.tenant.name if user.tenant else "System",
        "tenant_type": tenant_type,
        "primary_device_id": user.primary_device_id,
        "profile_data": profile_data
    }

class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        data = super().validate(attrs)
        data['user'] = get_user_profile_data(self.user)
        return data


class CourseSerializer(serializers.ModelSerializer):
    enrolled_count = serializers.SerializerMethodField()
    units_count = serializers.SerializerMethodField()

    class Meta:
        model = Course
        fields = ['id', 'code', 'name', 'duration_years', 'created_at', 'enrolled_count', 'units_count']

    def get_enrolled_count(self, obj):
        return obj.enrolled_students.count()

    def get_units_count(self, obj):
        return obj.curriculum_units.values('unit').distinct().count()

class UnitSerializer(serializers.ModelSerializer):
    courses_count = serializers.SerializerMethodField()
    lecturers_count = serializers.SerializerMethodField()

    class Meta:
        model = Unit
        fields = ['id', 'code', 'name', 'description', 'created_at', 'courses_count', 'lecturers_count']

    def get_courses_count(self, obj):
        return obj.curriculum_mappings.values('course').distinct().count()

    def get_lecturers_count(self, obj):
        return obj.assigned_lecturers.count()

class CurriculumUnitSerializer(serializers.ModelSerializer):
    unit_code = serializers.CharField(source='unit.code', read_only=True)
    unit_name = serializers.CharField(source='unit.name', read_only=True)
    course_code = serializers.CharField(source='course.code', read_only=True)
    course_name = serializers.CharField(source='course.name', read_only=True)

    class Meta:
        model = CurriculumUnit
        fields = ['id', 'course', 'course_code', 'course_name', 'unit', 'unit_code', 'unit_name', 'year_of_study', 'semester']

class LecturerUnitAssignmentSerializer(serializers.ModelSerializer):
    unit_code = serializers.CharField(source='unit.code', read_only=True)
    unit_name = serializers.CharField(source='unit.name', read_only=True)
    lecturer_name = serializers.SerializerMethodField()
    lecturer_username = serializers.CharField(source='lecturer.username', read_only=True)

    class Meta:
        model = LecturerUnitAssignment
        fields = ['id', 'lecturer', 'lecturer_username', 'lecturer_name', 'unit', 'unit_code', 'unit_name', 'created_at']

    def get_lecturer_name(self, obj):
        return obj.lecturer.get_full_name() or obj.lecturer.username

class CampusProfileSerializer(serializers.ModelSerializer):
    course_code = serializers.CharField(source='course.code', read_only=True)
    course_name = serializers.CharField(source='course.name', read_only=True)

    class Meta:
        model = CampusProfile
        fields = ['student_id', 'department', 'major', 'course', 'course_code', 'course_name', 'year_of_study', 'semester', 'cohort_name']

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
    unit_code = serializers.CharField(source='unit.code', read_only=True)
    unit_name = serializers.CharField(source='unit.name', read_only=True)

    class Meta:
        model = LectureSession
        fields = ['id', 'lecturer', 'lecturer_username', 'unit', 'unit_code', 'unit_name', 'course_code', 'course_name', 'venue', 'is_active', 'start_time', 'end_time', 'latitude', 'longitude']
        read_only_fields = ['lecturer', 'start_time', 'end_time']

class LectureSessionDetailSerializer(LectureSessionSerializer):
    attendance_records = serializers.SerializerMethodField()
    absent_students = serializers.SerializerMethodField()

    class Meta(LectureSessionSerializer.Meta):
        fields = LectureSessionSerializer.Meta.fields + ['attendance_records', 'absent_students']

    def get_attendance_records(self, obj):
        records = AttendanceRecord.objects.filter(session=obj)
        return AttendanceRecordSerializer(records, many=True).data

    def get_absent_students(self, obj):
        # Find enrolled students for this unit
        enrolled_users = []
        if obj.unit:
            mappings = CurriculumUnit.objects.filter(unit=obj.unit)
            for m in mappings:
                profiles = CampusProfile.objects.filter(
                    course=m.course,
                    year_of_study=m.year_of_study,
                    semester=m.semester
                ).select_related('user')
                for p in profiles:
                    enrolled_users.append(p.user)
        else:
            # Fallback by matching course_code to Unit code or Course code
            unit = Unit.objects.filter(code__iexact=obj.course_code, tenant=obj.tenant).first()
            if unit:
                mappings = CurriculumUnit.objects.filter(unit=unit)
                for m in mappings:
                    profiles = CampusProfile.objects.filter(
                        course=m.course,
                        year_of_study=m.year_of_study,
                        semester=m.semester
                    ).select_related('user')
                    for p in profiles:
                        enrolled_users.append(p.user)
            else:
                # If nothing mapped yet, fallback to students with matching major/course
                profiles = CampusProfile.objects.filter(
                    user__tenant=obj.tenant
                ).select_related('user')
                for p in profiles:
                    if p.major == obj.course_code or (p.course and p.course.code == obj.course_code):
                        enrolled_users.append(p.user)

        present_user_ids = set(AttendanceRecord.objects.filter(session=obj).values_list('student_id', flat=True))
        absent = []
        for u in set(enrolled_users):
            if u.id not in present_user_ids:
                student_id = u.username
                if hasattr(u, 'campus_profile'):
                    student_id = u.campus_profile.student_id or u.username
                absent.append({
                    "id": u.id,
                    "student_id": student_id,
                    "username": u.username,
                    "first_name": u.first_name,
                    "last_name": u.last_name,
                    "status": "Absent"
                })
        return absent

class AttendanceRecordSerializer(serializers.ModelSerializer):
    student_username = serializers.CharField(source='student.username', read_only=True)
    student_name = serializers.SerializerMethodField()
    student_id_code = serializers.SerializerMethodField()

    class Meta:
        model = AttendanceRecord
        fields = ['id', 'student', 'student_username', 'student_name', 'student_id_code', 'session', 'lecturer_scanned', 'biometric_verified', 'status', 'timestamp', 'last_seen_at', 'signature_image']
        read_only_fields = ['student', 'timestamp']

    def get_student_name(self, obj):
        return obj.student.get_full_name() or obj.student.username

    def get_student_id_code(self, obj):
        if hasattr(obj.student, 'campus_profile') and obj.student.campus_profile.student_id:
            return obj.student.campus_profile.student_id
        return obj.student.username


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

