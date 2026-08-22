from django.urls import re_path
from . import consumers

websocket_urlpatterns = [
    re_path(r'ws/attendance/$', consumers.AttendanceConsumer.as_asgi()),
    re_path(r'ws/lecturer/session/(?P<session_id>\d+)/$', consumers.LecturerSessionConsumer.as_asgi()),
    re_path(r'ws/dashboard/(?P<session_id>\d+)/$', consumers.DashboardConsumer.as_asgi()),
]
