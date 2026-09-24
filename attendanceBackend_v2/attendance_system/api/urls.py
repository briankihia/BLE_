from django.urls import path
from api import views
from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
)

urlpatterns = [
    # Auth (Rate limited to prevent brute force & credential stuffing)
    path('auth/register/', views.RegisterView.as_view(), name='register'),
    path('auth/login/', views.CustomTokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('auth/refresh/', views.CustomTokenRefreshView.as_view(), name='token_refresh'),
    path('auth/profile/', views.UserProfileView.as_view(), name='user_profile'),
    
    # Session
    path('sessions/start/', views.StartSessionView.as_view(), name='start_session'),
    path('sessions/end/', views.EndSessionView.as_view(), name='end_session'),
    path('sessions/<int:pk>/stats/', views.SessionStatsView.as_view(), name='session_stats'),
    path('sessions/<int:session_id>/tokens/', views.SessionActiveTokensView.as_view(), name='session_tokens'),
    
    path('lecturer/sessions/', views.LecturerSessionListView.as_view(), name='lecturer_sessions'),
    path('lecturer/sessions/<int:pk>/details/', views.LecturerSessionDetailView.as_view(), name='lecturer_session_details'),

    path('attendance/scan/', views.ScanView.as_view(), name='attendance_scan'),
    path('biometric/face-register/', views.FaceRegisterView.as_view(), name='face_register'),
    path('biometric/face-verify/', views.FaceVerifyView.as_view(), name='face_verify'),
    path('student/biometric-status/', views.StudentBiometricStatusView.as_view(), name='student_biometric_status'),
    path('verify/biometric/', views.BiometricView.as_view(), name='verify_biometric'),
    path('attendance/handshake/', views.VerifyHandshakeView.as_view(), name='verify_handshake'),
    path('client-log/', views.ClientLogView.as_view(), name='client_log'),
    path('attendance/heartbeat/', views.HeartbeatView.as_view(), name='heartbeat'),

    # QR Code
    path('qr/generate/', views.GenerateQRView.as_view(), name='qr_generate'),

    # Biometric WebAuthn
    path('register-device/', views.BiometricRegisterVerifyView.as_view(), name='register_device'),
    path('biometric/register/challenge/', views.BiometricRegisterChallengeView.as_view(), name='biometric_register_challenge'),
    path('biometric/register/verify/', views.BiometricRegisterVerifyView.as_view(), name='biometric_register_verify'),
    path('biometric/challenge/', views.BiometricChallengeView.as_view(), name='biometric_challenge'),
    path('biometric/verify/', views.BiometricVerifyView.as_view(), name='biometric_verify'),
    path('student/history/', views.StudentAttendanceHistoryView.as_view(), name='student_history'),
    path('attendance/checkout/', views.CheckoutView.as_view(), name='attendance_checkout'),
    path('attendance/submit-signature/', views.SubmitSignatureView.as_view(), name='submit_signature'),
    path('attendance/offline-batch-sync/', views.OfflineBatchSyncView.as_view(), name='offline_batch_sync'),
    path('sessions/<int:session_id>/export-pdf/', views.ExportSessionPDFView.as_view(), name='export_session_pdf'),

    # Lecturer Academic & Roster Routes
    path('lecturer/assigned-units/', views.LecturerAssignedUnitsView.as_view(), name='lecturer_assigned_units'),
    path('sessions/<int:session_id>/roster/', views.SessionRosterView.as_view(), name='session_roster'),

    # Admin Dashboard Routes
    path('admin/overview/', views.AdminDashboardOverviewView.as_view(), name='admin_overview'),
    path('admin/sessions/', views.AdminDashboardSessionsView.as_view(), name='admin_sessions'),
    path('admin/risk-students/', views.AdminDashboardRiskStudentsView.as_view(), name='admin_risk_students'),
    path('admin/security/', views.AdminDashboardSecurityView.as_view(), name='admin_security'),
    path('admin/ask/', views.AdminDashboardAskView.as_view(), name='admin_ask'),
    path('admin/tenants/', views.AdminDashboardTenantsView.as_view(), name='admin_tenants'),
    path('admin/users/', views.AdminDashboardUsersView.as_view(), name='admin_users'),
    path('admin/users/<str:username>/reset-device/', views.AdminDashboardResetDeviceView.as_view(), name='admin_reset_device'),
    path('admin/users/<str:username>/', views.AdminDashboardUserDetailView.as_view(), name='admin_user_detail'),

    # Admin Academic Structure Routes
    path('admin/courses/', views.AdminDashboardCoursesView.as_view(), name='admin_courses'),
    path('admin/courses/<int:pk>/', views.AdminDashboardCourseDetailView.as_view(), name='admin_course_detail'),
    path('admin/units/', views.AdminDashboardUnitsView.as_view(), name='admin_units'),
    path('admin/units/<int:pk>/', views.AdminDashboardUnitDetailView.as_view(), name='admin_unit_detail'),
    path('admin/curriculum/', views.AdminDashboardCurriculumView.as_view(), name='admin_curriculum'),
    path('admin/students/assign-cohort/', views.AdminDashboardAssignCohortView.as_view(), name='admin_assign_cohort'),
    path('admin/lecturer-units/', views.AdminDashboardLecturerUnitsView.as_view(), name='admin_lecturer_units'),
]
