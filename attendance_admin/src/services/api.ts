import * as mock from '../utils/mockData';

const getApiBase = () => {
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL;
  }
  return 'http://localhost:8000';
};

export const API_BASE = getApiBase();

let adminRefreshPromise: Promise<string | null> | null = null;

export async function refreshAdminToken(): Promise<string | null> {
  const refreshToken = localStorage.getItem('admin_refresh');
  if (!refreshToken) return null;

  if (adminRefreshPromise) {
    return adminRefreshPromise;
  }

  adminRefreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/auth/refresh/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refresh: refreshToken }),
      });

      if (!res.ok) {
        throw new Error(`Refresh failed with status ${res.status}`);
      }

      const data = await res.json();
      if (data.access) {
        localStorage.setItem('admin_token', data.access);
        if (data.refresh) {
          localStorage.setItem('admin_refresh', data.refresh);
        }
        return data.access as string;
      }
      return null;
    } catch (err) {
      console.warn('[Admin API] Refresh token invalid or expired:', err);
      localStorage.removeItem('admin_token');
      localStorage.removeItem('admin_refresh');
      localStorage.removeItem('admin_user');
      window.dispatchEvent(new Event('admin-auth-failed'));
      return null;
    } finally {
      adminRefreshPromise = null;
    }
  })();

  return adminRefreshPromise;
}

export async function adminFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
  const getHeaders = (token?: string | null) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> || {}),
    };
    const t = token || localStorage.getItem('admin_token');
    if (t) {
      headers['Authorization'] = `Bearer ${t}`;
    }
    const tenant = localStorage.getItem('admin_tenant');
    if (tenant) {
      headers['X-Tenant'] = tenant;
    }
    return headers;
  };

  let res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers: getHeaders(),
  });

  // If 401 Unauthorized, attempt auto-refresh and retry once
  if (res.status === 401 && endpoint !== '/api/auth/login/' && endpoint !== '/api/auth/refresh/') {
    console.log(`[Admin API] 401 on ${endpoint}. Attempting automatic token refresh...`);
    const newToken = await refreshAdminToken();
    if (newToken) {
      res = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers: getHeaders(newToken),
      });
    } else {
      localStorage.removeItem('admin_token');
      localStorage.removeItem('admin_refresh');
      localStorage.removeItem('admin_user');
      window.dispatchEvent(new Event('admin-auth-failed'));
      throw new Error('Session expired. Please log in again.');
    }
  }

  return res;
}

async function fetchJson<T>(endpoint: string, fallback: T): Promise<T> {
  try {
    const res = await adminFetch(endpoint);
    if (res.status === 403) {
      console.warn(`[Admin API] 403 Forbidden for ${endpoint} - insufficient permissions`);
      return fallback;
    }
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    return await res.json() as T;
  } catch (err) {
    console.warn(`API call failed for ${endpoint}. Falling back to mock data.`, err);
    return fallback;
  }
}

export interface OverviewData {
  kpis: mock.KPICard[];
  trendWeeks: string[];
  trendData: number[];
  methodSplit: { face: number; webauthn: number };
  outcomeData: { verified: number; leftEarly: number; deviceMismatch: number; geofence: number; staleToken: number };
  ledgerRows: mock.LedgerRow[];
}

export async function getOverviewData(): Promise<OverviewData> {
  return fetchJson<OverviewData>('/api/admin/overview/', {
    kpis: [],
    trendWeeks: [],
    trendData: [],
    methodSplit: { face: 0, webauthn: 0 },
    outcomeData: { verified: 0, leftEarly: 0, deviceMismatch: 0, geofence: 0, staleToken: 0 },
    ledgerRows: []
  });
}

export async function getSessions(): Promise<mock.SessionData[]> {
  return fetchJson<mock.SessionData[]>('/api/admin/sessions/', []);
}

export async function getRiskStudents(): Promise<mock.RiskStudent[]> {
  const students = await fetchJson<mock.RiskStudent[]>('/api/admin/risk-students/', []);
  return students.sort((a, b) => a.pct - b.pct);
}

export interface SecurityData {
  kpis: {
    deviceBinding: number;
    geofence: number;
    staleTokens: number;
  };
  alerts: mock.AlertData[];
}

export async function getSecurityData(): Promise<SecurityData> {
  return fetchJson<SecurityData>('/api/admin/security/', {
    kpis: {
      deviceBinding: 0,
      geofence: 0,
      staleTokens: 0
    },
    alerts: []
  });
}

export interface TenantData {
  id: number;
  name: string;
  subdomain: string;
  is_active: boolean;
  created_at: string;
  students_count: number;
  lecturers_count: number;
  sessions_count: number;
}

export async function getTenants(): Promise<TenantData[]> {
  return fetchJson<TenantData[]>('/api/admin/tenants/', []);
}

export async function createTenant(
  name: string, 
  subdomain: string,
  adminUsername: string,
  adminEmail: string,
  adminPassword: string
): Promise<TenantData> {
  const res = await adminFetch('/api/admin/tenants/', {
    method: 'POST',
    body: JSON.stringify({ 
      name, 
      subdomain, 
      admin_username: adminUsername, 
      admin_email: adminEmail, 
      admin_password: adminPassword 
    })
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.detail || `HTTP error! status: ${res.status}`);
  }
  return await res.json() as TenantData;
}

export interface StudentUser {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  primary_device_id: string;
  attendance_rate: number;
  course_name?: string;
  course_code?: string;
  year_of_study?: number;
  semester?: number;
  cohort_name?: string;
}

export interface LecturerUser {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  sessions_count: number;
}

export interface UserRegistryData {
  students: StudentUser[];
  lecturers: LecturerUser[];
}

export async function getUsers(): Promise<UserRegistryData> {
  return fetchJson<UserRegistryData>('/api/admin/users/', { students: [], lecturers: [] });
}

export async function createUser(userData: Record<string, string>): Promise<any> {
  const res = await adminFetch('/api/admin/users/', {
    method: 'POST',
    body: JSON.stringify(userData)
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.detail || `HTTP error! status: ${res.status}`);
  }
  return await res.json();
}

export async function resetDevice(username: string): Promise<any> {
  const res = await adminFetch(`/api/admin/users/${username}/reset-device/`, {
    method: 'POST'
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.detail || `HTTP error! status: ${res.status}`);
  }
  return await res.json();
}

export async function updateUser(username: string, userData: Record<string, string>): Promise<any> {
  const res = await adminFetch(`/api/admin/users/${username}/`, {
    method: 'PUT',
    body: JSON.stringify(userData)
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.detail || `HTTP error! status: ${res.status}`);
  }
  return await res.json();
}

export async function deleteUser(username: string): Promise<any> {
  const res = await adminFetch(`/api/admin/users/${username}/`, {
    method: 'DELETE'
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.detail || `HTTP error! status: ${res.status}`);
  }
  return await res.json();
}

// -------------------------------------------------------------
// Academic Structure APIs (Courses, Units, Curriculum, Cohorts)
// -------------------------------------------------------------

export interface CourseData {
  id: number;
  code: string;
  name: string;
  duration_years: number;
  created_at: string;
  enrolled_count: number;
  units_count: number;
}

export interface UnitData {
  id: number;
  code: string;
  name: string;
  description: string;
  created_at: string;
  courses_count: number;
  lecturers_count: number;
}

export interface CurriculumUnitData {
  id: number;
  course: number;
  course_code: string;
  course_name: string;
  unit: number;
  unit_code: string;
  unit_name: string;
  year_of_study: number;
  semester: number;
}

export interface LecturerUnitAssignmentData {
  id: number;
  lecturer: number;
  lecturer_username: string;
  lecturer_name: string;
  unit: number;
  unit_code: string;
  unit_name: string;
  created_at: string;
}

export async function getCourses(): Promise<CourseData[]> {
  return fetchJson<CourseData[]>('/api/admin/courses/', []);
}

export async function createCourse(code: string, name: string, duration_years: number = 4): Promise<CourseData> {
  const res = await adminFetch('/api/admin/courses/', {
    method: 'POST',
    body: JSON.stringify({ code, name, duration_years })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.detail || 'Failed to create course');
  }
  return await res.json();
}

export async function deleteCourse(id: number): Promise<any> {
  const res = await adminFetch(`/api/admin/courses/${id}/`, {
    method: 'DELETE'
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.detail || 'Failed to delete course');
  }
  return await res.json();
}

export async function getUnits(): Promise<UnitData[]> {
  return fetchJson<UnitData[]>('/api/admin/units/', []);
}

export async function createUnit(code: string, name: string, description: string = ''): Promise<UnitData> {
  const res = await adminFetch('/api/admin/units/', {
    method: 'POST',
    body: JSON.stringify({ code, name, description })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.detail || 'Failed to create unit');
  }
  return await res.json();
}

export async function deleteUnit(id: number): Promise<any> {
  const res = await adminFetch(`/api/admin/units/${id}/`, {
    method: 'DELETE'
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.detail || 'Failed to delete unit');
  }
  return await res.json();
}

export async function getCurriculum(courseId?: number): Promise<CurriculumUnitData[]> {
  const url = courseId ? `/api/admin/curriculum/?course_id=${courseId}` : '/api/admin/curriculum/';
  return fetchJson<CurriculumUnitData[]>(url, []);
}

export async function addCurriculumUnit(course_id: number, unit_id: number, year_of_study: number, semester: number): Promise<CurriculumUnitData> {
  const res = await adminFetch('/api/admin/curriculum/', {
    method: 'POST',
    body: JSON.stringify({ course_id, unit_id, year_of_study, semester })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.detail || 'Failed to map unit into curriculum');
  }
  return await res.json();
}

export async function removeCurriculumUnit(id: number): Promise<any> {
  const res = await adminFetch(`/api/admin/curriculum/?id=${id}`, {
    method: 'DELETE'
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.detail || 'Failed to remove curriculum unit');
  }
  return await res.json();
}

export async function assignCohort(
  course_id: number,
  year_of_study: number,
  semester: number,
  student_ids: number[] = [],
  assign_all: boolean = false,
  cohort_name: string = ''
): Promise<{ message: string; assigned_count: number }> {
  const res = await adminFetch('/api/admin/students/assign-cohort/', {
    method: 'POST',
    body: JSON.stringify({
      course_id,
      year_of_study,
      semester,
      student_ids,
      assign_all,
      cohort_name
    })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.detail || 'Failed to assign cohort');
  }
  return await res.json();
}

export async function getLecturerUnits(lecturerId?: number): Promise<LecturerUnitAssignmentData[]> {
  const url = lecturerId ? `/api/admin/lecturer-units/?lecturer_id=${lecturerId}` : '/api/admin/lecturer-units/';
  return fetchJson<LecturerUnitAssignmentData[]>(url, []);
}

export async function assignLecturerUnits(lecturer_id: number, unit_ids: number[]): Promise<{ message: string }> {
  const res = await adminFetch('/api/admin/lecturer-units/', {
    method: 'POST',
    body: JSON.stringify({ lecturer_id, unit_ids })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.detail || 'Failed to allocate units to lecturer');
  }
  return await res.json();
}

export async function removeLecturerUnit(id: number): Promise<any> {
  const res = await adminFetch(`/api/admin/lecturer-units/?id=${id}`, {
    method: 'DELETE'
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || err.detail || 'Failed to remove lecturer unit assignment');
  }
  return await res.json();
}

export async function askAI(query: string, currentSnapshot: any): Promise<string> {
  try {
    const res = await adminFetch('/api/admin/ask/', {
      method: 'POST',
      body: JSON.stringify({ query, dataset: currentSnapshot })
    });
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const data = await res.json();
    return data.answer || data.content || '';
  } catch (err) {
    console.warn("Django AI proxy failed. Trying client-side direct request or fallback mockup.", err);
    return callClaudeClientDirectly(query, currentSnapshot);
  }
}

async function callClaudeClientDirectly(query: string, currentSnapshot: any): Promise<string> {
  // Fallback to direct client call if they have an API key or mock response
  try {
    const systemPrompt = `You are the embedded data analyst for ATTENDA, a university biometric attendance audit console.
You are given a JSON snapshot of the current attendance dataset.
Answer the admin's question directly and specifically, citing real numbers from the dataset.
Keep the answer tight: 3-6 sentences, plain text, no markdown headers. Write like a sharp analyst briefing a colleague.`;

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { 
        "Content-Type": "application/json",
        "x-api-key": "YOUR_API_KEY" // Needs to be configured by the user, otherwise it falls back
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 1000,
        system: systemPrompt,
        messages: [{
          role: "user",
          content: `Dataset snapshot:\n${JSON.stringify(currentSnapshot)}\n\nQuestion: ${query}`
        }]
      })
    });
    const data = await res.json();
    return (data.content || []).map((b: any) => b.text || "").join("\n").trim();
  } catch (err: any) {
    // Generate a smart mock analyst answer if all else fails
    console.error("Direct Claude call failed:", err);
    return `[Mock Analyst Response] Based on the current dataset, here is the quick breakdown for your query "${query}":
- Overall class attendance is currently steady at 87.4% across 6 departments.
- SCJ 300 (Systems Programming) is showing the highest risk profile, with 4 students trending down.
- Stale BLE token replay attempts (34 cases) are concentrated around LH-3, suggesting potential beacon packet sniffing or sharing.
- Verification outcomes show a 3.3% early departure rate (612 instances), which warrants continuous background heartbeat monitoring.`;
  }
}
