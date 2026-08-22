import { useAuth } from '@/context/AuthContext';

export const Terminology = {
  CAMPUS: {
    attendee: "Student",
    attendeePlural: "Students",
    facilitator: "Lecturer",
    facilitatorPlural: "Lecturers",
    session: "Lecture Class",
    sessionPlural: "Lecture Classes",
    sessionCode: "Course Code",
    sessionName: "Course Name",
    location: "Venue",
    profileHeader: "Academic Information",
    profileIdLabel: "Student Registration ID",
    field1Label: "Department",
    field2Label: "Degree Program",
    classAttendance: "Class Attendance",
    biometricStatusCheck: "Only students can check verification status",
    verifyIdentityPrompt: "How would you like to verify your attendance?",
    classroomSignalVerified: "Class Signal Verified",
    classroomBeaconScanning: "Scanning for class signal...",
    lecturerSignalPrompt: "Stay inside the lecture room. The system is scanning for the active session signal...",
    verifyIdentitySuccess: "Please proceed with identity verification to record your attendance.",
    attendanceSavedSuccess: "Attendance Recorded with Signature!",
    presenceLoggedSuccess: "Your presence has been officially logged. You can now close this screen.",
    
    // Supervisor/Lecturer Session Broadcasting Dashboard keys
    startAttendanceSession: "Start Attendance Session",
    courseCodePlaceholder: "Course Code (e.g., CS101)",
    venuePlaceholder: "Class Venue / Room (e.g., Hall 4)",
    startSessionBtn: "Activate Session",
    endSessionBtn: "End Session",
    locationAccessRequired: "Location access is required to verify your presence in the classroom.",
    manualEntryBtn: "Manual Entry",
    manualEntryTitle: "Manual Student Entry",
    manualEntryDescription: "Enter the Student ID / Admission Number manually if scanning fails.",
    manualEntryPlaceholder: "Student ID / Reg No",
    verifyStudentBtn: "Verify Student",
    classLabel: "Class",
    broadcastTokenBtn: "Broadcast Signal",
    waitingForScans: "Waiting for attendees..."
  },
  ENTERPRISE: {
    attendee: "Employee",
    attendeePlural: "Employees",
    facilitator: "Supervisor/Manager",
    facilitatorPlural: "Supervisors/Managers",
    session: "Shift/Meeting",
    sessionPlural: "Shifts/Meetings",
    sessionCode: "Shift/Meeting Code",
    sessionName: "Meeting Title",
    location: "Location / Room",
    profileHeader: "Employment Information",
    profileIdLabel: "Employee ID",
    field1Label: "Division/Department",
    field2Label: "Job Title",
    classAttendance: "Shift Clock-in",
    biometricStatusCheck: "Only employees can check verification status",
    verifyIdentityPrompt: "How would you like to verify your shift clock-in?",
    classroomSignalVerified: "Shift Signal Verified",
    classroomBeaconScanning: "Scanning for shift signal...",
    lecturerSignalPrompt: "Stay inside the work site. The system is scanning for the active shift signal...",
    verifyIdentitySuccess: "Please proceed with identity verification to clock in for your shift.",
    attendanceSavedSuccess: "Shift Clock-in Recorded with Signature!",
    presenceLoggedSuccess: "Your clock-in has been officially logged. You can now close this screen.",
    
    // Supervisor/Lecturer Session Broadcasting Dashboard keys
    startAttendanceSession: "Start Shift / Activity Session",
    courseCodePlaceholder: "Shift / Task Code (e.g., SHIFT-A)",
    venuePlaceholder: "Location / Room (e.g., Conference Room B)",
    startSessionBtn: "Activate Shift",
    endSessionBtn: "End Shift",
    locationAccessRequired: "Location access is required to verify your presence at the work site.",
    manualEntryBtn: "Manual Entry",
    manualEntryTitle: "Manual Employee Entry",
    manualEntryDescription: "Enter the Employee ID manually if scanning fails.",
    manualEntryPlaceholder: "Employee ID",
    verifyStudentBtn: "Verify Employee",
    classLabel: "Shift",
    broadcastTokenBtn: "Broadcast Signal",
    waitingForScans: "Waiting for logs..."
  }
};

export function useTerminology() {
  const { user } = useAuth();
  const type = (user?.tenant_type || 'CAMPUS') as 'CAMPUS' | 'ENTERPRISE';
  return Terminology[type];
}

