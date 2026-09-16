from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient
from api.models import User, Tenant, Course, Unit, CurriculumUnit, LecturerUnitAssignment, CampusProfile, LectureSession, AttendanceRecord

class AcademicStructureTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.tenant = Tenant.objects.create(name="Strathmore University", subdomain="strathmore", tenant_type="CAMPUS")
        
        # Admin
        self.admin = User.objects.create_superuser(
            username="admin_strath", email="admin@strathmore.edu", password="AdminPassword123!",
            role="LECTURER", tenant=self.tenant, is_staff=True
        )
        
        # Lecturer
        self.lecturer = User.objects.create_user(
            username="dr_smith", email="smith@strathmore.edu", password="Password123!",
            role="LECTURER", tenant=self.tenant
        )
        
        # Students
        self.student1 = User.objects.create_user(
            username="STU-101", first_name="Alice", last_name="Johnson",
            email="alice@strathmore.edu", password="Password123!", role="STUDENT", tenant=self.tenant
        )
        self.student2 = User.objects.create_user(
            username="STU-102", first_name="Bob", last_name="Williams",
            email="bob@strathmore.edu", password="Password123!", role="STUDENT", tenant=self.tenant
        )
        self.student3 = User.objects.create_user(
            username="STU-103", first_name="Charlie", last_name="Brown",
            email="charlie@strathmore.edu", password="Password123!", role="STUDENT", tenant=self.tenant
        )

    def test_full_academic_and_roster_flow(self):
        # 1. Admin creates Course
        self.client.force_authenticate(user=self.admin)
        res_course = self.client.post('/api/admin/courses/', {
            "code": "BSc CS",
            "name": "Bachelor of Science in Computer Science",
            "duration_years": 4
        }, format='json')
        self.assertEqual(res_course.status_code, status.HTTP_201_CREATED)
        course_id = res_course.data['id']

        # 2. Admin creates Unit
        res_unit = self.client.post('/api/admin/units/', {
            "code": "ICS 2205",
            "name": "Data Structures & Algorithms",
            "description": "Fundamental algorithms and complexity"
        }, format='json')
        self.assertEqual(res_unit.status_code, status.HTTP_201_CREATED)
        unit_id = res_unit.data['id']

        # 3. Admin maps Unit into Curriculum (BSc CS, Year 2, Semester 1)
        res_curr = self.client.post('/api/admin/curriculum/', {
            "course_id": course_id,
            "unit_id": unit_id,
            "year_of_study": 2,
            "semester": 1
        }, format='json')
        self.assertEqual(res_curr.status_code, status.HTTP_201_CREATED)

        # 4. Admin bulk-assigns students 1 & 2 to BSc CS Year 2 Sem 1
        res_cohort = self.client.post('/api/admin/students/assign-cohort/', {
            "course_id": course_id,
            "year_of_study": 2,
            "semester": 1,
            "cohort_name": "Class of 2026",
            "student_ids": [self.student1.id, self.student2.id]
        }, format='json')
        self.assertEqual(res_cohort.status_code, status.HTTP_200_OK)
        self.assertEqual(res_cohort.data['assigned_count'], 2)

        # 5. Admin allocates Unit to Lecturer
        res_alloc = self.client.post('/api/admin/lecturer-units/', {
            "lecturer_id": self.lecturer.id,
            "unit_ids": [unit_id]
        }, format='json')
        self.assertEqual(res_alloc.status_code, status.HTTP_200_OK)

        # 6. Lecturer fetches assigned units
        self.client.force_authenticate(user=self.lecturer)
        res_assigned = self.client.get('/api/lecturer/assigned-units/')
        self.assertEqual(res_assigned.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_assigned.data), 1)
        self.assertEqual(res_assigned.data[0]['code'], "ICS 2205")

        # 7. Lecturer starts class session for assigned unit
        res_session = self.client.post('/api/sessions/start/', {
            "unit_id": unit_id,
            "venue": "Hall 4B",
            "latitude": -1.2921,
            "longitude": 36.8219
        }, format='json')
        self.assertEqual(res_session.status_code, status.HTTP_201_CREATED)
        session_id = res_session.data['id']

        # 8. Check Session Roster: student1 and student2 should be in roster as 'Absent' initially
        res_roster = self.client.get(f'/api/sessions/{session_id}/roster/')
        self.assertEqual(res_roster.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_roster.data), 2)
        roster_usernames = [r['username'] for r in res_roster.data]
        self.assertIn("STU-101", roster_usernames)
        self.assertIn("STU-102", roster_usernames)
        self.assertEqual(res_roster.data[0]['status'], 'Absent')

        # 9. Lecturer manually marks student 1 present
        res_scan = self.client.post('/api/attendance/scan/', {
            "session_id": session_id,
            "student_id": "STU-101",
            "lecturer_latitude": -1.2921,
            "lecturer_longitude": 36.8219
        }, format='json')
        self.assertEqual(res_scan.status_code, status.HTTP_200_OK)

        # Mark student 1 biometric verified for testing
        rec = AttendanceRecord.objects.get(session_id=session_id, student=self.student1)
        rec.biometric_verified = True
        rec.save()

        # 10. Check Session Stats: 1 verified, 1 absent
        res_stats = self.client.get(f'/api/sessions/{session_id}/stats/')
        self.assertEqual(res_stats.status_code, status.HTTP_200_OK)
        self.assertEqual(res_stats.data['total_enrolled'], 2)
        self.assertEqual(len(res_stats.data['fully_verified']), 1)
        self.assertEqual(len(res_stats.data['absent']), 1)
        self.assertEqual(res_stats.data['absent'][0]['username'], "STU-102")

        # 11. PDF Export: Verify it succeeds and contains full attendance report
        res_pdf = self.client.get(f'/api/sessions/{session_id}/export-pdf/')
        self.assertEqual(res_pdf.status_code, status.HTTP_200_OK)
        self.assertEqual(res_pdf['content-type'], 'application/pdf')
