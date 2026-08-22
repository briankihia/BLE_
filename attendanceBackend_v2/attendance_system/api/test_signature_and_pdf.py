from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient
from django.contrib.auth import get_user_model
from django.utils import timezone
from api.models import LectureSession, AttendanceRecord
import base64
import os

User = get_user_model()

class SignatureAndPDFTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        
        # Create users
        self.lecturer = User.objects.create_user(
            username='lecturer1',
            password='password123',
            role='LECTURER'
        )
        self.student = User.objects.create_user(
            username='student1',
            password='password123',
            role='STUDENT'
        )
        
        # Create session
        self.session = LectureSession.objects.create(
            lecturer=self.lecturer,
            course_code='CS101',
            course_name='Introduction to Programming',
            venue='Room 101',
            is_active=True
        )
        
        # Create attendance record
        self.record = AttendanceRecord.objects.create(
            student=self.student,
            session=self.session,
            lecturer_scanned=True,
            biometric_verified=False
        )

        # 1x1 transparent PNG base64 string
        self.base64_signature = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="

    def test_submit_signature_unauthenticated(self):
        url = reverse('submit_signature')
        response = self.client.post(url, {
            'session_id': self.session.id,
            'signature': self.base64_signature
        }, format='json')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_submit_signature_as_lecturer_fails(self):
        self.client.force_authenticate(user=self.lecturer)
        url = reverse('submit_signature')
        response = self.client.post(url, {
            'session_id': self.session.id,
            'signature': self.base64_signature
        }, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_submit_signature_without_biometrics_fails(self):
        self.client.force_authenticate(user=self.student)
        url = reverse('submit_signature')
        response = self.client.post(url, {
            'session_id': self.session.id,
            'signature': self.base64_signature
        }, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("Biometric verification is required", response.data['error'])

    def test_submit_signature_success(self):
        # Set biometrics verified
        self.record.biometric_verified = True
        self.record.save()

        self.client.force_authenticate(user=self.student)
        url = reverse('submit_signature')
        response = self.client.post(url, {
            'session_id': self.session.id,
            'signature': self.base64_signature
        }, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['status'], 'SUCCESS')
        
        # Verify database update
        self.record.refresh_from_db()
        self.assertTrue(self.record.signature_image)
        self.assertTrue(os.path.exists(self.record.signature_image.path))
        
        # Clean up file
        if os.path.exists(self.record.signature_image.path):
            os.remove(self.record.signature_image.path)

    def test_export_pdf_as_student_fails(self):
        self.client.force_authenticate(user=self.student)
        url = reverse('export_session_pdf', kwargs={'session_id': self.session.id})
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_export_pdf_as_lecturer_success(self):
        self.client.force_authenticate(user=self.lecturer)
        url = reverse('export_session_pdf', kwargs={'session_id': self.session.id})
        response = self.client.get(url)
        
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response['content-type'], 'application/pdf')
        self.assertIn('attachment', response['content-disposition'])
        self.assertTrue(len(b"".join(response.streaming_content)) > 0)
