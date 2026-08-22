# Smart Attendance System Backend

A robust Django-based backend system for managing student attendance using multi-factor biometric verification. This platform enables educational institutions to track attendance securely via facial recognition, WebAuthn (Fingerprint/Device Biometrics), and location-based verification.

## 🌟 Key Features

### 👥 User Roles & Access Control
- **Students & Lecturers**: Distinct roles with tailored capabilities.
- **JWT Authentication**: Secure API access using JSON Web Tokens.
- **User Profiles**: Manage personal accounts and biometric credentials.

### 🛡️ Multi-Factor Attendance Verification
- **Facial Recognition**: Integrated with `dlib` and `face_recognition` to generate and verify 128-dimensional face encoding vectors.
- **WebAuthn / Fingerprint**: Support for hardware-level biometric authentication (e.g., Touch ID, Face ID, YubiKey) via challenge-response endpoints.
- **Proximity & Geo-location Check**: Verifies if the student is actively within the physical range of the lecturer during the session.

### 📅 Lecture Session Management
- **Lecturer Controls**: Lecturers can start, monitor, and end lecture sessions dynamically.
- **BLE Handshake Integration**: Replaced QR codes with secure, proximity-based Bluetooth Low Energy (BLE) scanning using rotating encrypted UUIDs for seamless attendance.
- **Continuous Presence Tracking**: Tracks student presence via periodic heartbeats. Background services handle auto-disconnection and real-time absence tracking.
- **Real-time Statistics**: Retrieve active session details and real-time attendance statistics.

## 🛠️ Technology Stack

- **Framework**: Django & Django REST Framework (DRF)
- **Database**: SQLite (Development) / PostgreSQL (Production ready via Docker)
- **Biometrics**: `dlib`, `face_recognition`
- **Authentication**: JWT (`djangorestframework-simplejwt`), WebAuthn
- **Deployment**: Docker, Docker Compose, ready for [Render.com](https://render.com) deployment

## 🚀 Getting Started

### Prerequisites

- Python 3.11+
- CMake (Required for building `dlib` if not using pre-compiled binaries)
- Optional: Docker & Docker Compose

### Local Development Setup

1. **Clone the repository and jump into the directory:**
   ```bash
   cd attendance_backend
   ```

2. **Create and activate a virtual environment:**
   ```bash
   python -m venv venv
   # On Windows
   venv\Scripts\activate
   # On Linux/Mac
   source venv/bin/activate
   ```

3. **Install Dependencies:**
   Since Dlib can be tricky to compile, you can use pre-built binaries or install the requirements.
   ```bash
   pip install -r attendance_system/requirements.txt
   ```

4. **Run Database Migrations:**
   ```bash
   cd attendance_system
   python manage.py migrate
   ```

5. **Start the Development Server:**
   ```bash
   python manage.py runserver
   ```

### Docker Deployment

A `Dockerfile` and `render.yaml` are included for seamless containerized deployment. 

```bash
docker build -t attendance_backend .
docker run -p 8000:8000 attendance_backend
```

## 📬 API Endpoints Overview

- **Auth**: `/api/auth/register/`, `/api/auth/login/`, `/api/auth/profile/`
- **Sessions**: `/api/sessions/start/`, `/api/sessions/end/`, `/api/sessions/<id>/stats/`
- **Attendance**: `/api/attendance/scan/`, `/api/attendance/handshake/`, `/api/attendance/heartbeat/`, `/api/qr/generate/`
- **Facial Biometrics**: `/api/biometric/face-register/`, `/api/biometric/face-verify/`
- **WebAuthn Biometrics**: `/api/biometric/register/challenge/`, `/api/biometric/verify/`

*For complete API documentation, refer to the Postman collection or Swagger UI if configured.*

## 🔒 Security

This system handles sensitive biometric and session data.
- **Face Encodings** are stored as arrays, not as raw images.
- **WebAuthn Credentials** utilize asymmetric cryptography for maximum security.
- **BLE Attendance Security**: Broadcasted BLE UUIDs are dynamically rotated, and handshakes are verified against server timestamps (rejecting handshakes older than 60 seconds).
- Ensure the production environment is strictly served over **HTTPS**.
