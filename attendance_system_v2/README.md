# Biometric Attendance System

A modern, secure, and efficient attendance tracking system designed for JKUAT, leveraging multi-modal biometric verification and real-time communication.

## 🚀 Overview

This system provides a robust solution for tracking student attendance using Face Recognition and WebAuthn (Fingerprint) biometrics. It features a seamless interaction between students and lecturers, with real-time updates via WebSockets.

## ✨ Key Features

### Frontend (Student & Lecturer Interfaces)
- **Multi-Modal Biometrics**: Support for both Face Recognition (`face-api.js`) and WebAuthn/Fingerprint verification.
- **Zero-Touch BLE Attendance**: Real-time generation of student-specific BLE broadcast tokens via WebSockets for session identification.
- **Background Presence Tracking**: Foreground service monitoring with continuous Bluetooth Low Energy (BLE) scanning to verify student presence every 5 minutes.
- **Real-time Updates**: Live attendance lists and session status powered by WebSockets.
- **Responsive Design**: Mobile-first, premium UI built with Tailwind CSS and Radix UI components.

### Backend (Core Logic)
- **Secure Authentication**: JWT-based authentication for students and lecturers.
- **Biometric Processing**: Server-side face encoding verification using `dlib` and `face-recognition`.
- **FIDO2/WebAuthn**: Robust implementation of WebAuthn for secure, passwordless biometric verification.
- **Real-time Logging**: Django Channels integration for instantaneous attendance events.
- **Database**: Integrated with Supabase (PostgreSQL) for scalable data storage.

## 🛠️ Tech Stack

- **Frontend**: [Next.js](https://nextjs.org/), TypeScript, Tailwind CSS, Radix UI.
- **Native Wrapper**: [Capacitor](https://capacitorjs.com/) (iOS & Android) with plugins for BLE (`@capacitor-community/bluetooth-le`), Local Notifications, and Device ID.
- **Backend**: [Django](https://www.djangoproject.com/), Django REST Framework, Django Channels (WebSockets), `face-recognition`, `webauthn`.
- **Storage**: Supabase (PostgreSQL), Redis (WebSocket channel layer).

## ⚙️ Getting Started

### Prerequisites
- Node.js (v18+)
- Python (v3.10+)
- Redis (for backend WebSockets)

### Frontend Setup
1. Clone the repository and navigate to the `biometric_attendance` directory.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Set up environment variables in `.env.local`:
   ```env
   NEXT_PUBLIC_API_URL=http://localhost:8000
   NEXT_PUBLIC_WS_URL=ws://localhost:8000
   ```
4. Build for Web or Native:
   - For web development: `npm run dev`
   - For Native Android testing:
     ```bash
     npm run build
     npx cap sync android
     npx cap run android
     ```

### Backend Setup
1. Navigate to the `backend/attendance_system` directory.
2. Create and activate a virtual environment.
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
4. Configure environment variables in `.env`.
5. Run migrations:
   ```bash
   python manage.py migrate
   ```
6. Start the development server:
   ```bash
   python manage.py runserver
   ```

## 🚀 Deployment (Vercel)

The frontend is fully optimized and configured for simple deployment on Vercel.

1. Push your repository to GitHub, GitLab, or Bitbucket.
2. Log in to [Vercel](https://vercel.com/) and click **Add New Project**.
3. Import your repository.
4. Expand **Environment Variables** and add your production backend URL:
   - Name: `NEXT_PUBLIC_API_URL`
   - Value: `https://your-production-django-api.com`
5. Click **Deploy**. Vercel will automatically detect Next.js, run `npm run build`, and serve the application.

*Note: The project is configured with `output: 'export'` in `next.config.mjs` to maintain compatibility with the native Android/Capacitor shell. Vercel completely supports this static export format without issue.*

## 📁 Project Structure

- `biometric_attendance/`: Next.js frontend application.
  - `app/`: Next.js 15 app router pages.
  - `components/`: Reusable UI and feature-specific components.
  - `hooks/`: Custom React hooks (e.g., WebSockets, auth).
- `backend/attendance_backend/attendance_system/`: Django backend application.
  - `api/`: Core business logic, views, models, and serializers.
  - `attendance_system/`: Central settings and configuration.

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.
