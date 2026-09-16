from django.db import models
from django.contrib.auth.models import AbstractUser

class Tenant(models.Model):
    TENANT_TYPES = (
        ('CAMPUS', 'Campus/College'),
        ('ENTERPRISE', 'Enterprise/Company'),
    )
    name = models.CharField(max_length=255)
    subdomain = models.CharField(max_length=63, unique=True)
    tenant_type = models.CharField(max_length=20, choices=TENANT_TYPES, default='CAMPUS')
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name

class User(AbstractUser):
    tenant = models.ForeignKey(Tenant, on_delete=models.SET_NULL, null=True, blank=True, related_name='users')
    ROLE_CHOICES = (
        ('STUDENT', 'Student'),
        ('LECTURER', 'Lecturer'),
    )
    role = models.CharField(max_length=10, choices=ROLE_CHOICES, default='STUDENT')
    primary_device_id = models.CharField(max_length=255, blank=True, null=True, help_text="Unique device ID for security checks")
    credential_id = models.CharField(max_length=255, blank=True, null=True, help_text="WebAuthn credential ID")
    public_key = models.BinaryField(null=True, blank=True, help_text="WebAuthn credential public key")
    face_encoding = models.JSONField(default=list, blank=True, help_text="128-dim face encoding vector")

    @property
    def profile_data(self):
        if self.tenant and self.tenant.tenant_type == 'CAMPUS':
            return getattr(self, 'campus_profile', None)
        elif self.tenant and self.tenant.tenant_type == 'ENTERPRISE':
            return getattr(self, 'enterprise_profile', None)
        return None

    def __str__(self):
        return f"{self.username} ({self.get_role_display()})"

class Course(models.Model):
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='courses')
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=255)
    duration_years = models.IntegerField(default=4)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('tenant', 'code')
        indexes = [
            models.Index(fields=['tenant', 'code']),
        ]

    def __str__(self):
        return f"{self.code} - {self.name}"

class Unit(models.Model):
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='units')
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('tenant', 'code')
        indexes = [
            models.Index(fields=['tenant', 'code']),
        ]

    def __str__(self):
        return f"{self.code} - {self.name}"

class CurriculumUnit(models.Model):
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name='curriculum_units')
    unit = models.ForeignKey(Unit, on_delete=models.CASCADE, related_name='curriculum_mappings')
    year_of_study = models.IntegerField(default=1)
    semester = models.IntegerField(default=1)

    class Meta:
        unique_together = ('course', 'unit', 'year_of_study', 'semester')
        indexes = [
            models.Index(fields=['course', 'year_of_study', 'semester']),
            models.Index(fields=['unit']),
        ]

    def __str__(self):
        return f"{self.course.code} (Y{self.year_of_study}S{self.semester}): {self.unit.code}"

class LecturerUnitAssignment(models.Model):
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='lecturer_assignments')
    lecturer = models.ForeignKey(User, on_delete=models.CASCADE, related_name='assigned_units')
    unit = models.ForeignKey(Unit, on_delete=models.CASCADE, related_name='assigned_lecturers')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('lecturer', 'unit')
        indexes = [
            models.Index(fields=['lecturer']),
            models.Index(fields=['unit']),
        ]

    def __str__(self):
        return f"{self.lecturer.username} -> {self.unit.code}"

class CampusProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='campus_profile')
    student_id = models.CharField(max_length=50, unique=True)
    department = models.CharField(max_length=100, blank=True, null=True)
    major = models.CharField(max_length=100, blank=True, null=True)
    course = models.ForeignKey(Course, on_delete=models.SET_NULL, null=True, blank=True, related_name='enrolled_students')
    year_of_study = models.IntegerField(default=1)
    semester = models.IntegerField(default=1)
    cohort_name = models.CharField(max_length=100, blank=True, null=True)

    def __str__(self):
        return f"Campus Profile for {self.user.username}"

class EnterpriseProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='enterprise_profile')
    employee_id = models.CharField(max_length=50, unique=True)
    department = models.CharField(max_length=100, blank=True, null=True)
    job_title = models.CharField(max_length=100, blank=True, null=True)
    date_joined = models.DateField(null=True, blank=True)
    manager = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='subordinates')

    def __str__(self):
        return f"Enterprise Profile for {self.user.username}"

class LectureSession(models.Model):
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, null=True, blank=True, related_name='sessions')
    lecturer = models.ForeignKey(User, on_delete=models.CASCADE, related_name='sessions')
    unit = models.ForeignKey(Unit, on_delete=models.SET_NULL, null=True, blank=True, related_name='sessions')
    course_code = models.CharField(max_length=20)
    course_name = models.CharField(max_length=100, default="Unknown Course") # Added default for migration
    venue = models.CharField(max_length=100, blank=True, null=True)
    is_active = models.BooleanField(default=True)
    start_time = models.DateTimeField(auto_now_add=True)
    end_time = models.DateTimeField(null=True, blank=True)
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)

    class Meta:
        indexes = [
            models.Index(fields=['lecturer', 'is_active']),
            models.Index(fields=['tenant', 'is_active']),
            models.Index(fields=['start_time']),
            models.Index(fields=['unit']),
        ]

    def __str__(self):
        return f"{self.course_code} - {self.start_time.strftime('%Y-%m-%d %H:%M')}"

class AttendanceRecord(models.Model):
    VERIFICATION_METHODS = (
        ('FACE', 'Face Recognition'),
        ('FINGERPRINT', 'WebAuthn Fingerprint'),
        ('NONE', 'None'),
    )
    student = models.ForeignKey(User, on_delete=models.CASCADE, related_name='attendances')
    session = models.ForeignKey(LectureSession, on_delete=models.CASCADE, related_name='records')
    lecturer_scanned = models.BooleanField(default=False, help_text="True if student was within range of lecturer")
    biometric_verified = models.BooleanField(default=False, help_text="True if biometric verification passed")
    verification_method = models.CharField(max_length=20, choices=VERIFICATION_METHODS, default='NONE')
    timestamp = models.DateTimeField(auto_now_add=True)
    signature_image = models.ImageField(upload_to='signatures/', null=True, blank=True, help_text="Cropped signature image file")
    
    # Heartbeat and continuous tracking
    last_seen_at = models.DateTimeField(null=True, blank=True)
    status_choices = (
        ('Present', 'Present'),
        ('Left Early', 'Left Early'),
        ('Completed', 'Completed')
    )
    status = models.CharField(max_length=20, choices=status_choices, default='Present')
    total_duration = models.IntegerField(default=0, help_text="Total minutes present")

    class Meta:
        unique_together = ('student', 'session')
        indexes = [
            models.Index(fields=['session', 'status']),
            models.Index(fields=['status', 'last_seen_at']),
            models.Index(fields=['student', 'timestamp']),
        ]

    def __str__(self):
        return f"{self.student.username} -> {self.session.course_code}"

class BiometricChallenge(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='challenges')
    challenge = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    class Meta:
        indexes = [
            models.Index(fields=['user', 'expires_at']),
        ]

    def __str__(self):
        return f"Challenge for {self.user.username} ({self.created_at})"

class BLEHandshake(models.Model):
    session = models.ForeignKey(LectureSession, on_delete=models.CASCADE, related_name='ble_handshakes')
    token = models.CharField(max_length=512)
    timestamp = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=['token']),
            models.Index(fields=['session', 'timestamp']),
        ]

    def __str__(self):
        return f"BLE Token for {self.session.course_code} at {self.timestamp}"
