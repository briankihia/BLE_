from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework import status
from django.utils import timezone
import datetime
from .models import User, LectureSession, AttendanceRecord, BLEHandshake

class BLEHandshakeFlowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        
        # Create Lecturer
        self.lecturer = User.objects.create_user(
            username='lecturer1', password='password123', role='LECTURER'
        )
        
        # Create Student
        self.student = User.objects.create_user(
            username='student1', password='password123', role='STUDENT'
        )
        
        # Create active Lecture Session
        self.session = LectureSession.objects.create(
            lecturer=self.lecturer,
            course_code='CS201',
            is_active=True
        )
        
        self.handshake_url = reverse('verify_handshake')
        self.tokens_url = reverse('session_tokens', args=[self.session.id])

    def test_case_insensitive_handshake_and_intermediate_state(self):
        # Create lowercase token in DB
        lowercase_token = "cafebab-0000-0000-0000-000000000000"
        BLEHandshake.objects.create(session=self.session, token=lowercase_token)
        
        # Authenticate student
        self.client.force_authenticate(user=self.student)
        
        # Call with UPPERCASE token
        uppercase_token = lowercase_token.upper()
        data = {
            'token': uppercase_token
        }
        
        response = self.client.post(self.handshake_url, data)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['status'], 'VERIFIED')
        self.assertEqual(response.data['session_id'], self.session.id)
        
        # Check record state (intermediate scanned state)
        record = AttendanceRecord.objects.get(student=self.student, session=self.session)
        self.assertTrue(record.lecturer_scanned)
        self.assertFalse(record.biometric_verified)
        self.assertEqual(record.verification_method, 'NONE')

    def test_session_active_tokens(self):
        # Create one recent token, and one expired token (>60s ago)
        recent_token = "11111111-1111-1111-1111-111111111111"
        expired_token = "22222222-2222-2222-2222-222222222222"
        
        handshake_recent = BLEHandshake.objects.create(session=self.session, token=recent_token)
        handshake_expired = BLEHandshake.objects.create(session=self.session, token=expired_token)
        
        # Manually alter timestamp of expired token to 90 seconds ago
        BLEHandshake.objects.filter(id=handshake_expired.id).update(
            timestamp=timezone.now() - datetime.timedelta(seconds=90)
        )
        
        # Authenticate student
        self.client.force_authenticate(user=self.student)
        
        response = self.client.get(self.tokens_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        
        active_tokens = response.data['active_tokens']
        self.assertIn(recent_token, active_tokens)
        self.assertNotIn(expired_token, active_tokens)
        self.assertEqual(len(active_tokens), 1)

    def test_session_tokens_permissions(self):
        # Authenticate lecturer (should be forbidden)
        self.client.force_authenticate(user=self.lecturer)
        response = self.client.get(self.tokens_url)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
