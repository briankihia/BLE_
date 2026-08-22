import os
from django.core.asgi import get_asgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'attendance_system.settings')

# Initialize Django ASGI application early to ensure the app registry is ready
django_application = get_asgi_application()

# These imports depend on models/apps, so they must come after get_asgi_application()
from channels.routing import ProtocolTypeRouter, URLRouter
from api.routing import websocket_urlpatterns
from api.middleware import JwtAuthMiddleware

application = ProtocolTypeRouter({
    "http": django_application,
    "websocket": JwtAuthMiddleware(
        URLRouter(
            websocket_urlpatterns
        )
    ),
})
