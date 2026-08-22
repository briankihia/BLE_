import os
import django
import json

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'attendance_system.settings')
django.setup()

from django.test import Client, TestCase
from api.models import User, LectureSession, AttendanceRecord, BLEHandshake
from api.services import generate_ble_handshake
from django.utils import timezone
import datetime

class HeartbeatTestCase(TestCase):
    def setUp(self):
        self.client = Client()
        self.lecturer = User.objects.create_user(username='lecturer1', password='password123', role='LECTURER')
        self.student = User.objects.create_user(username='student1', password='password123', role='STUDENT')
        self.session = LectureSession.objects.create(lecturer=self.lecturer, course_code='CS101', course_name='Intro to CS')
        
        # Get student token
        response = self.client.post('/api/auth/login/', {'username': 'student1', 'password': 'password123'}, content_type='application/json')
        self.student_token = response.json().get('access')
        self.auth_headers = {'HTTP_AUTHORIZATION': f'Bearer {self.student_token}'}

    def test_verify_handshake_and_heartbeat(self):
        # 1. Generate BLE Handshake token
        token = generate_ble_handshake(self.session.id)
        BLEHandshake.objects.create(session=self.session, token=token)

        # 2. Student verifies handshake
        response = self.client.post('/api/attendance/handshake/', {'token': token}, content_type='application/json', **self.auth_headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['status'], 'VERIFIED')

        # Check record created
        record = AttendanceRecord.objects.get(student=self.student, session=self.session)
        self.assertEqual(record.status, 'Present')
        self.assertIsNotNone(record.last_seen_at)

        # 3. Send Heartbeat
        # Move time forward slightly
        old_last_seen = record.last_seen_at
        
        response = self.client.post('/api/attendance/heartbeat/', {'session_id': self.session.id}, content_type='application/json', **self.auth_headers)
        self.assertEqual(response.status_code, 200)
        
        record.refresh_from_db()
        self.assertGreater(record.last_seen_at, old_last_seen)
        self.assertEqual(record.status, 'Present')

    def test_expired_handshake(self):
        # 1. Generate BLE Handshake token with old timestamp
        token = generate_ble_handshake(self.session.id)
        handshake = BLEHandshake.objects.create(session=self.session, token=token)
        
        # Manually alter the timestamp to 65 seconds ago in the database
        BLEHandshake.objects.filter(id=handshake.id).update(
            timestamp=timezone.now() - datetime.timedelta(seconds=65)
        )

        # 2. Student verifies handshake
        response = self.client.post('/api/attendance/handshake/', {'token': token}, content_type='application/json', **self.auth_headers)
        self.assertEqual(response.status_code, 400)
        self.assertIn('expired', response.json()['error'].lower())

    def test_heartbeat_without_record(self):
        # Send heartbeat without first verifying handshake
        response = self.client.post('/api/attendance/heartbeat/', {'session_id': self.session.id}, content_type='application/json', **self.auth_headers)
        self.assertEqual(response.status_code, 404)
