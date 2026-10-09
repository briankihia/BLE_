import json
from channels.generic.websocket import AsyncWebsocketConsumer

class AttendanceConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        # We assume the user is authenticated via middleware
        self.user = self.scope["user"]
        
        if self.user.is_anonymous:
            await self.close()
        else:
            self.group_name = f"student_{self.user.id}"
            await self.channel_layer.group_add(
                self.group_name,
                self.channel_name
            )
            await self.accept()

    async def disconnect(self, close_code):
        if hasattr(self, 'group_name'):
            await self.channel_layer.group_discard(
                self.group_name,
                self.channel_name
            )

    async def receive(self, text_data):
        # We don't expect much upstream traffic for this spec, mainly push downstream
        pass

    async def biometric_unlock(self, event):
        # Send message to WebSocket
        await self.send(text_data=json.dumps({
            "type": "BIOMETRIC_UNLOCK",
            "session_id": event["session_id"],
            "message": event.get("message", "Please verify biometrics.")
        }))

import asyncio
from channels.db import database_sync_to_async
from .models import LectureSession, BLEHandshake
from .services import generate_ble_handshake

class LecturerSessionConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.user = self.scope["user"]
        self.session_id = self.scope['url_route']['kwargs']['session_id']
        
        if self.user.is_anonymous or (str(self.user.role).upper() != 'LECTURER' and not self.user.is_superuser and not self.user.is_staff):
            print(f" [WS CONNECT REJECTED] User '{self.user}' (role: {getattr(self.user, 'role', None)}) not authorized for session {self.session_id}")
            await self.close(code=4403)
            return
            
        # Verify ownership
        is_owner = await self.is_session_owner(self.session_id, self.user)
        if not is_owner and not self.user.is_superuser:
            print(f" [WS CONNECT REJECTED] Lecturer '{self.user.username}' is not owner of active session {self.session_id}")
            await self.close(code=4403)
            return

        self.group_name = f"lecturer_session_{self.session_id}"
        await self.channel_layer.group_add(
            self.group_name,
            self.channel_name
        )
        await self.accept()
        print(f" [WS CONNECT SUCCESS] Lecturer '{self.user.username}' connected to session {self.session_id}")
        
        # Start background task to broadcast token every 30s
        self.broadcast_task = asyncio.create_task(self.broadcast_ble_token())

    async def disconnect(self, close_code):
        print(f" [WS DISCONNECT] Lecturer '{self.user.username}' disconnected from session {self.session_id} (code: {close_code})")
        if hasattr(self, 'broadcast_task'):
            self.broadcast_task.cancel()
            
        if hasattr(self, 'group_name'):
            await self.channel_layer.group_discard(
                self.group_name,
                self.channel_name
            )

    async def receive(self, text_data):
        try:
            data = json.loads(text_data)
            if data.get('type') == 'CLIENT_LOG':
                level = data.get('level', 'INFO')
                message = data.get('message', '')
                print(f"📡 [CLIENT LOG - Lecturer (WS) - {self.user.username}] [{level}]: {message}")
        except Exception as e:
            print(f" [WS LOG ERROR] Failed to parse client log from WS: {e}")

    async def broadcast_ble_token(self):
        while True:
            # Generate and save a new token
            token = await self.create_ble_token(self.session_id)
            if token:
                print(f" [WS BLE TOKEN] Generated new token '{token}' for session {self.session_id}. Rotated in DB and broadcasting...")
                await self.send(text_data=json.dumps({
                    "type": "BLE_TOKEN_UPDATE",
                    "token": token
                }))
            # Wait 30 seconds before next rotation
            await asyncio.sleep(30)
            
    @database_sync_to_async
    def is_session_owner(self, session_id, user):
        try:
            session = LectureSession.objects.get(id=session_id)
            return session.lecturer == user and session.is_active
        except LectureSession.DoesNotExist:
            return False
            
    @database_sync_to_async
    def create_ble_token(self, session_id):
        try:
            session = LectureSession.objects.get(id=session_id)
            token = generate_ble_handshake(session.id)
            BLEHandshake.objects.create(session=session, token=token)
            return token
        except LectureSession.DoesNotExist:
            return None

class DashboardConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.user = self.scope["user"]
        self.session_id = self.scope['url_route']['kwargs']['session_id']
        
        if self.user.is_anonymous or self.user.role != 'LECTURER':
            await self.close(code=4403)
            return
            
        # Verify ownership
        is_owner = await self.is_session_owner(self.session_id, self.user)
        if not is_owner:
            await self.close(code=4403)
            return

        self.group_name = f"dashboard_{self.session_id}"
        await self.channel_layer.group_add(
            self.group_name,
            self.channel_name
        )
        await self.accept()

    async def disconnect(self, close_code):
        if hasattr(self, 'group_name'):
            await self.channel_layer.group_discard(
                self.group_name,
                self.channel_name
            )

    async def presence_update(self, event):
        # Broadcast presence update to dashboard
        await self.send(text_data=json.dumps({
            "type": "PRESENCE_UPDATE",
            "student_id": event["student_id"],
            "status": event["status"],
            "last_seen_at": event.get("last_seen_at"),
            "total_duration": event.get("total_duration")
        }))
        
    @database_sync_to_async
    def is_session_owner(self, session_id, user):
        try:
            session = LectureSession.objects.get(id=session_id)
            return session.lecturer == user
        except LectureSession.DoesNotExist:
            return False
