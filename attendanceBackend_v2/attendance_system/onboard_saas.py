import os
import django
from django.utils import timezone
import datetime

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'attendance_system.settings')
django.setup()

from django.contrib.auth import get_user_model
from api.models import Tenant, LectureSession, AttendanceRecord, CampusProfile, EnterpriseProfile

User = get_user_model()

def onboard():
    print("--- Starting SaaS Tenant Onboarding ---")

    # 1. Create JKUAT Tenant
    jkuat_tenant, created = Tenant.objects.get_or_create(
        subdomain='jkuat',
        defaults={
            'name': 'Jomo Kenyatta University of Agriculture and Technology',
            'tenant_type': 'CAMPUS'
        }
    )
    if created:
        print("Created JKUAT Tenant.")
    else:
        print("JKUAT Tenant already exists.")

    # 2. Create ACME Tenant
    acme_tenant, created = Tenant.objects.get_or_create(
        subdomain='acme',
        defaults={
            'name': 'Acme Corporation',
            'tenant_type': 'ENTERPRISE'
        }
    )
    if created:
        print("Created ACME Corporation Tenant.")
    else:
        print("ACME Corporation Tenant already exists.")

    # 3. Create JKUAT Admin
    jkuat_admin_username = 'jkuat_admin'
    jkuat_admin, created = User.objects.get_or_create(
        username=jkuat_admin_username,
        defaults={
            'email': 'admin@jkuat.ac.ke',
            'first_name': 'JKUAT',
            'last_name': 'Admin',
            'is_staff': True,
            'is_superuser': False,
            'role': 'LECTURER',
            'tenant': jkuat_tenant
        }
    )
    if created:
        jkuat_admin.set_password('adminpassword123')
        jkuat_admin.save()
        print("Created JKUAT Admin: jkuat_admin / adminpassword123")
    else:
        print("JKUAT Admin already exists.")

    # 4. Create ACME Admin
    acme_admin_username = 'acme_admin'
    acme_admin, created = User.objects.get_or_create(
        username=acme_admin_username,
        defaults={
            'email': 'admin@acme.corp',
            'first_name': 'Acme',
            'last_name': 'Admin',
            'is_staff': True,
            'is_superuser': False,
            'role': 'LECTURER',
            'tenant': acme_tenant
        }
    )
    if created:
        acme_admin.set_password('adminpassword123')
        acme_admin.save()
        print("Created ACME Admin: acme_admin / adminpassword123")
    else:
        print("ACME Admin already exists.")

    # 5. Create JKUAT Lecturer
    jkuat_lec, _ = User.objects.get_or_create(
        username='jkuat_lecturer',
        defaults={
            'first_name': 'Dr. John',
            'last_name': 'Lecturer',
            'role': 'LECTURER',
            'tenant': jkuat_tenant
        }
    )
    CampusProfile.objects.get_or_create(
        user=jkuat_lec,
        defaults={
            'student_id': 'LEC-5021',
            'department': 'School of Computing',
            'major': 'Lecturer / Staff',
            'year_of_study': 0
        }
    )

    # 6. Create ACME Lecturer
    acme_lec, _ = User.objects.get_or_create(
        username='acme_lecturer',
        defaults={
            'first_name': 'Prof. Alice',
            'last_name': 'Acme',
            'role': 'LECTURER',
            'tenant': acme_tenant
        }
    )
    EnterpriseProfile.objects.get_or_create(
        user=acme_lec,
        defaults={
            'employee_id': 'SUP-1082',
            'department': 'Engineering Dept',
            'job_title': 'Engineering Manager'
        }
    )

    # 7. Create JKUAT Student
    jkuat_student, _ = User.objects.get_or_create(
        username='jkuat_student',
        defaults={
            'first_name': 'Brian',
            'last_name': 'Student',
            'role': 'STUDENT',
            'tenant': jkuat_tenant
        }
    )
    CampusProfile.objects.get_or_create(
        user=jkuat_student,
        defaults={
            'student_id': 'CCS/00021/18',
            'department': 'School of Computing',
            'major': 'BSc. Computer Science',
            'year_of_study': 2
        }
    )

    # 8. Create ACME Employee/Student
    acme_student, _ = User.objects.get_or_create(
        username='acme_employee',
        defaults={
            'first_name': 'Charlie',
            'last_name': 'Acme',
            'role': 'STUDENT',
            'tenant': acme_tenant
        }
    )
    EnterpriseProfile.objects.get_or_create(
        user=acme_student,
        defaults={
            'employee_id': 'EMP-4029',
            'department': 'Engineering Dept',
            'job_title': 'Junior Software Engineer'
        }
    )

    # Seed isolated session data
    # Create JKUAT Session
    jkuat_session, created = LectureSession.objects.get_or_create(
        course_code='SCJ 300',
        lecturer=jkuat_lec,
        defaults={
            'course_name': 'Systems Programming',
            'venue': 'LH-3',
            'is_active': True,
            'tenant': jkuat_tenant
        }
    )
    if created:
        # Create Attendance Record
        AttendanceRecord.objects.get_or_create(
            student=jkuat_student,
            session=jkuat_session,
            defaults={
                'biometric_verified': True,
                'verification_method': 'FACE',
                'status': 'Present'
            }
        )
        print("Seeded JKUAT attendance data.")

    # Create ACME Session
    acme_session, created = LectureSession.objects.get_or_create(
        course_code='ACME-101',
        lecturer=acme_lec,
        defaults={
            'course_name': 'Corporate Compliance',
            'venue': 'Conference Hall A',
            'is_active': True,
            'tenant': acme_tenant
        }
    )
    if created:
        # Create Attendance Record
        AttendanceRecord.objects.get_or_create(
            student=acme_student,
            session=acme_session,
            defaults={
                'biometric_verified': True,
                'verification_method': 'FINGERPRINT',
                'status': 'Present'
            }
        )
        print("Seeded ACME attendance data.")

    print("--- SaaS Onboarding Complete ---")

if __name__ == '__main__':
    onboard()
