"""
Custom DRF Throttle classes for multi-tier API rate limiting and attack prevention.
"""

from rest_framework.throttling import AnonRateThrottle, UserRateThrottle, SimpleRateThrottle


class AuthAnonRateThrottle(AnonRateThrottle):
    """
    Strict rate limiting for unauthenticated authentication endpoints (Login, Refresh).
    Prevents credential stuffing, password spraying, and brute-force attacks.
    """
    scope = 'auth'


class BiometricRateThrottle(SimpleRateThrottle):
    """
    Rate limiting for CPU-intensive biometric endpoints (Facial recognition, WebAuthn).
    Protects the server from CPU exhaustion / DoS attacks.
    Rates by User ID if authenticated, or by IP address if anonymous.
    """
    scope = 'biometric'

    def get_cache_key(self, request, view):
        if request.user and request.user.is_authenticated:
            ident = f"user_{request.user.pk}"
        else:
            ident = f"ip_{self.get_ident(request)}"

        return self.cache_format % {
            'scope': self.scope,
            'ident': ident
        }


class HandshakeRateThrottle(SimpleRateThrottle):
    """
    Rate limiting for BLE token handshakes, QR scans, and attendance submissions.
    Prevents token guessing, replay attacks, and attendance spoofing.
    """
    scope = 'handshake'

    def get_cache_key(self, request, view):
        if request.user and request.user.is_authenticated:
            ident = f"user_{request.user.pk}"
        else:
            ident = f"ip_{self.get_ident(request)}"

        return self.cache_format % {
            'scope': self.scope,
            'ident': ident
        }


class HeartbeatRateThrottle(UserRateThrottle):
    """
    Rate limiting for continuous presence heartbeat endpoints.
    Allows normal periodic heartbeats (e.g. every 10-30 seconds) while preventing
    malicious clients from flooding database write operations.
    """
    scope = 'heartbeat'


class AdminRateThrottle(UserRateThrottle):
    """
    Rate limiting for sensitive admin queries, security metrics, and bulk operations.
    """
    scope = 'admin'
