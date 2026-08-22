from api.models import Tenant
from django.utils.deprecation import MiddlewareMixin

class TenantMiddleware(MiddlewareMixin):
    def process_request(self, request):
        # 1. Try to get tenant from custom X-Tenant header
        tenant_subdomain = request.headers.get('X-Tenant')
        
        # 2. Extract tenant from host subdomain (e.g. jkuat.attenda.com -> jkuat)
        if not tenant_subdomain:
            host = request.get_host().split(':')[0]
            parts = host.split('.')
            if len(parts) > 2:
                # E.g. jkuat.localhost -> parts = ['jkuat', 'localhost']
                # jkuat.attenda.com -> parts = ['jkuat', 'attenda', 'com']
                tenant_subdomain = parts[0]
            elif len(parts) == 2 and parts[1] == 'localhost':
                # Allow subdomain.localhost
                tenant_subdomain = parts[0]
                
        # 3. Retrieve Tenant from DB
        request.tenant = None
        if tenant_subdomain:
            try:
                request.tenant = Tenant.objects.get(subdomain=tenant_subdomain.lower(), is_active=True)
            except Tenant.DoesNotExist:
                pass
                
        # 4. Fallback to authenticated user's tenant if middleware request.tenant is still unresolved
        # This will be processed after authentication middleware is run, but we can do a lazy property 
        # or we just rely on views accessing user.tenant if request.tenant is not set.
        # Let's write a lazy tenant property or update it in views/middleware later.
        # Let's also check if request.user exists (processed later in django lifecycle, so we check it in views).
