import React, { useEffect, useState } from 'react';
import {
  getCourses,
  createCourse,
  deleteCourse,
  getUnits,
  createUnit,
  deleteUnit,
  getCurriculum,
  addCurriculumUnit,
  removeCurriculumUnit,
  assignCohort,
  getLecturerUnits,
  assignLecturerUnits,
  removeLecturerUnit,
  getUsers,
  type CourseData,
  type UnitData,
  type CurriculumUnitData,
  type LecturerUnitAssignmentData,
  type StudentUser,
  type LecturerUser
} from '../services/api';

export const Academic: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'courses' | 'units' | 'curriculum' | 'cohorts' | 'lecturers'>('courses');
  const [loading, setLoading] = useState(true);

  // Data
  const [courses, setCourses] = useState<CourseData[]>([]);
  const [units, setUnits] = useState<UnitData[]>([]);
  const [curriculum, setCurriculum] = useState<CurriculumUnitData[]>([]);
  const [lecturerAssignments, setLecturerAssignments] = useState<LecturerUnitAssignmentData[]>([]);
  const [students, setStudents] = useState<StudentUser[]>([]);
  const [lecturers, setLecturers] = useState<LecturerUser[]>([]);

  // Course Form
  const [courseCode, setCourseCode] = useState('');
  const [courseName, setCourseName] = useState('');
  const [courseDuration, setCourseDuration] = useState(4);
  const [courseSubmitting, setCourseSubmitting] = useState(false);

  // Unit Form
  const [unitCode, setUnitCode] = useState('');
  const [unitName, setUnitName] = useState('');
  const [unitDesc, setUnitDesc] = useState('');
  const [unitSubmitting, setUnitSubmitting] = useState(false);

  // Curriculum Form
  const [selectedCurriculumCourse, setSelectedCurriculumCourse] = useState<number | ''>('');
  const [currYear, setCurrYear] = useState(1);
  const [currSem, setCurrSem] = useState(1);
  const [currUnitId, setCurrUnitId] = useState<number | ''>('');
  const [currSubmitting, setCurrSubmitting] = useState(false);

  // Cohort Assignment Form
  const [cohortCourseId, setCohortCourseId] = useState<number | ''>('');
  const [cohortYear, setCohortYear] = useState(1);
  const [cohortSem, setCohortSem] = useState(1);
  const [cohortName, setCohortName] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [cohortSubmitting, setCohortSubmitting] = useState(false);

  // Lecturer Allocation Form
  const [allocLecturerId, setAllocLecturerId] = useState<number | ''>('');
  const [allocSelectedUnitIds, setAllocSelectedUnitIds] = useState<number[]>([]);
  const [allocSubmitting, setAllocSubmitting] = useState(false);

  // Notification / Alerts
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showMsg = (type: 'success' | 'error', text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 5000);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [c, u, curr, la, users] = await Promise.all([
        getCourses(),
        getUnits(),
        getCurriculum(),
        getLecturerUnits(),
        getUsers()
      ]);
      setCourses(c || []);
      setUnits(u || []);
      setCurriculum(curr || []);
      setLecturerAssignments(la || []);
      setStudents(users?.students || []);
      setLecturers(users?.lecturers || []);

      if (c && c.length > 0 && selectedCurriculumCourse === '') {
        setSelectedCurriculumCourse(c[0].id);
      }
      if (c && c.length > 0 && cohortCourseId === '') {
        setCohortCourseId(c[0].id);
      }
    } catch (err: any) {
      showMsg('error', err.message || 'Failed to load academic data');
    } finally {
      setLoading(false);
    }
  };

  // --- Handlers ---
  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseCode.trim() || !courseName.trim()) {
      showMsg('error', 'Course code and name are required.');
      return;
    }
    setCourseSubmitting(true);
    try {
      await createCourse(courseCode.trim(), courseName.trim(), courseDuration);
      showMsg('success', `Course '${courseCode}' created successfully.`);
      setCourseCode('');
      setCourseName('');
      loadAll();
    } catch (err: any) {
      showMsg('error', err.message || 'Failed to create course');
    } finally {
      setCourseSubmitting(false);
    }
  };

  const handleDeleteCourse = async (course: CourseData) => {
    if (!confirm(`Are you sure you want to delete course ${course.code} (${course.name})?`)) return;
    try {
      await deleteCourse(course.id);
      showMsg('success', `Course '${course.code}' deleted.`);
      loadAll();
    } catch (err: any) {
      showMsg('error', err.message || 'Failed to delete course');
    }
  };

  const handleCreateUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitCode.trim() || !unitName.trim()) {
      showMsg('error', 'Unit code and title are required.');
      return;
    }
    setUnitSubmitting(true);
    try {
      await createUnit(unitCode.trim(), unitName.trim(), unitDesc.trim());
      showMsg('success', `Unit '${unitCode}' added to catalog.`);
      setUnitCode('');
      setUnitName('');
      setUnitDesc('');
      loadAll();
    } catch (err: any) {
      showMsg('error', err.message || 'Failed to create unit');
    } finally {
      setUnitSubmitting(false);
    }
  };

  const handleDeleteUnit = async (unit: UnitData) => {
    if (!confirm(`Are you sure you want to delete unit ${unit.code} (${unit.name})?`)) return;
    try {
      await deleteUnit(unit.id);
      showMsg('success', `Unit '${unit.code}' deleted.`);
      loadAll();
    } catch (err: any) {
      showMsg('error', err.message || 'Failed to delete unit');
    }
  };

  const handleAddCurriculumMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCurriculumCourse || !currUnitId) {
      showMsg('error', 'Please select a course and a unit.');
      return;
    }
    setCurrSubmitting(true);
    try {
      await addCurriculumUnit(Number(selectedCurriculumCourse), Number(currUnitId), currYear, currSem);
      showMsg('success', 'Unit successfully mapped to curriculum.');
      setCurrUnitId('');
      const updated = await getCurriculum(Number(selectedCurriculumCourse));
      setCurriculum(updated);
    } catch (err: any) {
      showMsg('error', err.message || 'Failed to add curriculum mapping');
    } finally {
      setCurrSubmitting(false);
    }
  };

  const handleRemoveCurriculumMapping = async (id: number) => {
    try {
      await removeCurriculumUnit(id);
      showMsg('success', 'Unit removed from curriculum.');
      const updated = await getCurriculum(selectedCurriculumCourse ? Number(selectedCurriculumCourse) : undefined);
      setCurriculum(updated);
    } catch (err: any) {
      showMsg('error', err.message || 'Failed to remove unit');
    }
  };

  const handleAssignCohort = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cohortCourseId) {
      showMsg('error', 'Please select a target course.');
      return;
    }
    if (selectedStudentIds.length === 0) {
      showMsg('error', 'Please select at least one student.');
      return;
    }
    setCohortSubmitting(true);
    try {
      const res = await assignCohort(
        Number(cohortCourseId),
        cohortYear,
        cohortSem,
        selectedStudentIds,
        false,
        cohortName.trim()
      );
      showMsg('success', res.message);
      setSelectedStudentIds([]);
      loadAll();
    } catch (err: any) {
      showMsg('error', err.message || 'Failed to assign cohort');
    } finally {
      setCohortSubmitting(false);
    }
  };

  const handleAssignLecturerUnits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocLecturerId) {
      showMsg('error', 'Please select a lecturer.');
      return;
    }
    if (allocSelectedUnitIds.length === 0) {
      showMsg('error', 'Please select at least one unit.');
      return;
    }
    setAllocSubmitting(true);
    try {
      const res = await assignLecturerUnits(Number(allocLecturerId), allocSelectedUnitIds);
      showMsg('success', res.message);
      setAllocSelectedUnitIds([]);
      const updated = await getLecturerUnits();
      setLecturerAssignments(updated);
    } catch (err: any) {
      showMsg('error', err.message || 'Failed to assign units');
    } finally {
      setAllocSubmitting(false);
    }
  };

  const handleRemoveLecturerUnit = async (id: number) => {
    try {
      await removeLecturerUnit(id);
      showMsg('success', 'Lecturer unit allocation removed.');
      const updated = await getLecturerUnits();
      setLecturerAssignments(updated);
    } catch (err: any) {
      showMsg('error', err.message || 'Failed to remove allocation');
    }
  };

  const filteredStudents = students.filter(s => {
    const term = studentSearch.toLowerCase();
    return (
      s.username.toLowerCase().includes(term) ||
      s.first_name.toLowerCase().includes(term) ||
      s.last_name.toLowerCase().includes(term) ||
      s.email.toLowerCase().includes(term)
    );
  });

  const toggleStudentSelect = (id: number) => {
    setSelectedStudentIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAllStudents = () => {
    if (selectedStudentIds.length === filteredStudents.length) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(filteredStudents.map(s => s.id));
    }
  };

  const currentCourse = courses.find(c => c.id === Number(selectedCurriculumCourse));
  const maxYears = currentCourse ? currentCourse.duration_years : 4;

  return (
    <div style={{ padding: '24px 32px 60px' }}>
      {/* Notifications */}
      {msg && (
        <div style={{
          padding: '12px 18px',
          marginBottom: 20,
          borderRadius: 4,
          background: msg.type === 'success' ? '#123A32' : '#3D1D16',
          color: msg.type === 'success' ? '#1FA98E' : '#D6472B',
          border: `1px solid ${msg.type === 'success' ? '#1FA98E' : '#D6472B'}`,
          fontSize: 13,
          fontWeight: 500
        }}>
          {msg.text}
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid var(--line)', paddingBottom: 12, marginBottom: 24 }}>
        {[
          { id: 'courses', label: 'Degree Programs / Courses' },
          { id: 'units', label: 'Units Catalog' },
          { id: 'curriculum', label: 'Curriculum Matrix (Years & Semesters)' },
          { id: 'cohorts', label: 'Student Cohort Assignment' },
          { id: 'lecturers', label: 'Lecturer Unit Allocations' }
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as any)}
            style={{
              background: activeTab === t.id ? 'var(--panel-2)' : 'transparent',
              color: activeTab === t.id ? 'var(--amber)' : 'var(--ink-dim)',
              border: activeTab === t.id ? '1px solid var(--line)' : '1px solid transparent',
              padding: '8px 16px',
              borderRadius: 4,
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all .15s'
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-dim)', fontFamily: 'var(--mono)' }}>
          Loading Academic Hierarchy...
        </div>
      ) : (
        <>
          {/* TAB 1: COURSES */}
          {activeTab === 'courses' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 24 }}>
              <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 4, padding: 20 }}>
                <h3 style={{ fontSize: 16, marginBottom: 16, fontFamily: 'var(--display)' }}>Active Programs & Courses ({courses.length})</h3>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--line)', color: 'var(--ink-faint)', textAlign: 'left' }}>
                      <th style={{ padding: '8px 12px' }}>Code</th>
                      <th style={{ padding: '8px 12px' }}>Program Name</th>
                      <th style={{ padding: '8px 12px' }}>Duration</th>
                      <th style={{ padding: '8px 12px' }}>Enrolled</th>
                      <th style={{ padding: '8px 12px' }}>Units</th>
                      <th style={{ padding: '8px 12px', textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {courses.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ padding: 24, textAlign: 'center', color: 'var(--ink-faint)' }}>
                          No academic courses found. Provision one on the right.
                        </td>
                      </tr>
                    ) : (
                      courses.map(c => (
                        <tr key={c.id} style={{ borderBottom: '1px solid var(--line-soft)' }}>
                          <td style={{ padding: '12px', fontFamily: 'var(--mono)', fontWeight: 600, color: 'var(--amber)' }}>{c.code}</td>
                          <td style={{ padding: '12px' }}>{c.name}</td>
                          <td style={{ padding: '12px', color: 'var(--ink-dim)' }}>{c.duration_years} Years</td>
                          <td style={{ padding: '12px' }}>
                            <span style={{ background: 'var(--panel-2)', padding: '3px 8px', borderRadius: 12, fontSize: 11, color: 'var(--teal)' }}>
                              {c.enrolled_count} Students
                            </span>
                          </td>
                          <td style={{ padding: '12px' }}>
                            <span style={{ background: 'var(--panel-2)', padding: '3px 8px', borderRadius: 12, fontSize: 11, color: 'var(--blue)' }}>
                              {c.units_count} Units
                            </span>
                          </td>
                          <td style={{ padding: '12px', textAlign: 'right' }}>
                            <button
                              onClick={() => handleDeleteCourse(c)}
                              style={{ background: 'transparent', border: 'none', color: 'var(--rust)', cursor: 'pointer', fontSize: 12 }}
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Add Course Form */}
              <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 4, padding: 20, height: 'fit-content' }}>
                <h3 style={{ fontSize: 15, marginBottom: 16, fontFamily: 'var(--display)' }}>Create Degree / Program</h3>
                <form onSubmit={handleCreateCourse} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--ink-faint)', marginBottom: 6 }}>PROGRAM CODE</label>
                    <input
                      type="text"
                      placeholder="e.g. BSc CS"
                      value={courseCode}
                      onChange={e => setCourseCode(e.target.value)}
                      style={{ width: '100%', padding: '8px 12px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 13 }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--ink-faint)', marginBottom: 6 }}>PROGRAM NAME</label>
                    <input
                      type="text"
                      placeholder="e.g. Bachelor of Science in Computer Science"
                      value={courseName}
                      onChange={e => setCourseName(e.target.value)}
                      style={{ width: '100%', padding: '8px 12px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 13 }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--ink-faint)', marginBottom: 6 }}>DURATION (YEARS)</label>
                    <select
                      value={courseDuration}
                      onChange={e => setCourseDuration(Number(e.target.value))}
                      style={{ width: '100%', padding: '8px 12px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 13 }}
                    >
                      {[1, 2, 3, 4, 5, 6].map(y => (
                        <option key={y} value={y}>{y} Years ({y * 2} Semesters)</option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={courseSubmitting}
                    style={{
                      marginTop: 8,
                      background: 'var(--amber)',
                      color: '#000',
                      border: 'none',
                      padding: '10px',
                      borderRadius: 2,
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    {courseSubmitting ? 'Creating...' : '+ Create Program'}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* TAB 2: UNITS */}
          {activeTab === 'units' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 24 }}>
              <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 4, padding: 20 }}>
                <h3 style={{ fontSize: 16, marginBottom: 16, fontFamily: 'var(--display)' }}>College Units Catalog ({units.length})</h3>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--line)', color: 'var(--ink-faint)', textAlign: 'left' }}>
                      <th style={{ padding: '8px 12px' }}>Unit Code</th>
                      <th style={{ padding: '8px 12px' }}>Unit Name</th>
                      <th style={{ padding: '8px 12px' }}>Taught In</th>
                      <th style={{ padding: '8px 12px' }}>Lecturers</th>
                      <th style={{ padding: '8px 12px', textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {units.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: 24, textAlign: 'center', color: 'var(--ink-faint)' }}>
                          No units registered. Add your first unit using the form on the right.
                        </td>
                      </tr>
                    ) : (
                      units.map(u => (
                        <tr key={u.id} style={{ borderBottom: '1px solid var(--line-soft)' }}>
                          <td style={{ padding: '12px', fontFamily: 'var(--mono)', fontWeight: 600, color: 'var(--teal)' }}>{u.code}</td>
                          <td style={{ padding: '12px' }}>
                            <div>{u.name}</div>
                            {u.description && <div style={{ fontSize: 11, color: 'var(--ink-faint)' }}>{u.description}</div>}
                          </td>
                          <td style={{ padding: '12px' }}>
                            <span style={{ background: 'var(--panel-2)', padding: '3px 8px', borderRadius: 12, fontSize: 11, color: 'var(--amber)' }}>
                              {u.courses_count} Programs
                            </span>
                          </td>
                          <td style={{ padding: '12px' }}>
                            <span style={{ background: 'var(--panel-2)', padding: '3px 8px', borderRadius: 12, fontSize: 11, color: 'var(--blue)' }}>
                              {u.lecturers_count} Allocated
                            </span>
                          </td>
                          <td style={{ padding: '12px', textAlign: 'right' }}>
                            <button
                              onClick={() => handleDeleteUnit(u)}
                              style={{ background: 'transparent', border: 'none', color: 'var(--rust)', cursor: 'pointer', fontSize: 12 }}
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Add Unit Form */}
              <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 4, padding: 20, height: 'fit-content' }}>
                <h3 style={{ fontSize: 15, marginBottom: 16, fontFamily: 'var(--display)' }}>Add New Unit</h3>
                <form onSubmit={handleCreateUnit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--ink-faint)', marginBottom: 6 }}>UNIT CODE</label>
                    <input
                      type="text"
                      placeholder="e.g. ICS 2205"
                      value={unitCode}
                      onChange={e => setUnitCode(e.target.value)}
                      style={{ width: '100%', padding: '8px 12px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 13 }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--ink-faint)', marginBottom: 6 }}>UNIT TITLE / NAME</label>
                    <input
                      type="text"
                      placeholder="e.g. Data Structures & Algorithms"
                      value={unitName}
                      onChange={e => setUnitName(e.target.value)}
                      style={{ width: '100%', padding: '8px 12px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 13 }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--ink-faint)', marginBottom: 6 }}>DESCRIPTION (OPTIONAL)</label>
                    <textarea
                      placeholder="Course objectives, prerequisites..."
                      rows={3}
                      value={unitDesc}
                      onChange={e => setUnitDesc(e.target.value)}
                      style={{ width: '100%', padding: '8px 12px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 13, resize: 'vertical' }}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={unitSubmitting}
                    style={{
                      marginTop: 8,
                      background: 'var(--teal)',
                      color: '#000',
                      border: 'none',
                      padding: '10px',
                      borderRadius: 2,
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    {unitSubmitting ? 'Saving...' : '+ Add Unit'}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* TAB 3: CURRICULUM MATRIX */}
          {activeTab === 'curriculum' && (
            <div>
              {/* Program Selector & Add Unit bar */}
              <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 4, padding: 18, marginBottom: 24, display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <label style={{ fontSize: 12, fontFamily: 'var(--mono)', color: 'var(--ink-faint)' }}>SELECT PROGRAM:</label>
                  <select
                    value={selectedCurriculumCourse}
                    onChange={async e => {
                      const cid = Number(e.target.value);
                      setSelectedCurriculumCourse(cid);
                      const updated = await getCurriculum(cid);
                      setCurriculum(updated);
                    }}
                    style={{ padding: '8px 14px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 13, minWidth: 260 }}
                  >
                    {courses.map(c => (
                      <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
                    ))}
                  </select>
                </div>

                <form onSubmit={handleAddCurriculumMapping} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <select
                    value={currYear}
                    onChange={e => setCurrYear(Number(e.target.value))}
                    style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 13 }}
                  >
                    {Array.from({ length: maxYears }, (_, i) => i + 1).map(y => (
                      <option key={y} value={y}>Year {y}</option>
                    ))}
                  </select>

                  <select
                    value={currSem}
                    onChange={e => setCurrSem(Number(e.target.value))}
                    style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 13 }}
                  >
                    <option value={1}>Semester 1</option>
                    <option value={2}>Semester 2</option>
                    <option value={3}>Semester 3</option>
                  </select>

                  <select
                    value={currUnitId}
                    onChange={e => setCurrUnitId(e.target.value ? Number(e.target.value) : '')}
                    style={{ padding: '8px 10px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 13, minWidth: 220 }}
                  >
                    <option value="">-- Choose Unit to Map --</option>
                    {units.map(u => (
                      <option key={u.id} value={u.id}>{u.code} - {u.name}</option>
                    ))}
                  </select>

                  <button
                    type="submit"
                    disabled={currSubmitting || !currUnitId}
                    style={{
                      background: 'var(--amber)',
                      color: '#000',
                      border: 'none',
                      padding: '8px 16px',
                      borderRadius: 2,
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    {currSubmitting ? 'Mapping...' : '+ Map Unit'}
                  </button>
                </form>
              </div>

              {/* Matrix of Years and Semesters */}
              {courses.length === 0 ? (
                <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-faint)' }}>
                  Please create at least one degree program before configuring curriculum.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  {Array.from({ length: maxYears }, (_, i) => i + 1).map(yearNum => (
                    <div key={yearNum} style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 4, padding: 20 }}>
                      <h4 style={{ fontSize: 15, fontFamily: 'var(--display)', color: 'var(--amber)', marginBottom: 14 }}>
                        Year {yearNum}
                      </h4>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                        {[1, 2].map(semNum => {
                          const semUnits = curriculum.filter(
                            m => m.course === Number(selectedCurriculumCourse) && m.year_of_study === yearNum && m.semester === semNum
                          );
                          return (
                            <div key={semNum} style={{ background: 'var(--panel-2)', border: '1px solid var(--line-soft)', borderRadius: 4, padding: 14 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                                <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-dim)', fontWeight: 600 }}>SEMESTER {semNum}</span>
                                <span style={{ fontSize: 11, color: 'var(--ink-faint)' }}>{semUnits.length} Units</span>
                              </div>

                              {semUnits.length === 0 ? (
                                <div style={{ fontSize: 12, color: 'var(--ink-faint)', fontStyle: 'italic', padding: '12px 0' }}>
                                  No units assigned to Year {yearNum}, Semester {semNum}.
                                </div>
                              ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                  {semUnits.map(item => (
                                    <div
                                      key={item.id}
                                      style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        background: 'var(--bg)',
                                        border: '1px solid var(--line)',
                                        padding: '8px 12px',
                                        borderRadius: 2
                                      }}
                                    >
                                      <div>
                                        <span style={{ fontFamily: 'var(--mono)', fontWeight: 600, color: 'var(--teal)', marginRight: 8 }}>
                                          {item.unit_code}
                                        </span>
                                        <span style={{ fontSize: 12, color: 'var(--ink)' }}>{item.unit_name}</span>
                                      </div>
                                      <button
                                        onClick={() => handleRemoveCurriculumMapping(item.id)}
                                        style={{ background: 'transparent', border: 'none', color: 'var(--rust)', cursor: 'pointer', fontSize: 13, padding: '2px 6px' }}
                                        title="Remove unit from this semester"
                                      >
                                        &times;
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: COHORT ASSIGNMENT */}
          {activeTab === 'cohorts' && (
            <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 24 }}>
              {/* Cohort Target Selection */}
              <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 4, padding: 20, height: 'fit-content' }}>
                <h3 style={{ fontSize: 15, marginBottom: 16, fontFamily: 'var(--display)' }}>Assign Group to Course & Semester</h3>
                <form onSubmit={handleAssignCohort} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--ink-faint)', marginBottom: 6 }}>DEGREE / COURSE</label>
                    <select
                      value={cohortCourseId}
                      onChange={e => setCohortCourseId(Number(e.target.value))}
                      style={{ width: '100%', padding: '8px 12px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 13 }}
                    >
                      {courses.map(c => (
                        <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--ink-faint)', marginBottom: 6 }}>YEAR</label>
                      <select
                        value={cohortYear}
                        onChange={e => setCohortYear(Number(e.target.value))}
                        style={{ width: '100%', padding: '8px 12px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 13 }}
                      >
                        {[1, 2, 3, 4, 5, 6].map(y => (
                          <option key={y} value={y}>Year {y}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--ink-faint)', marginBottom: 6 }}>SEMESTER</label>
                      <select
                        value={cohortSem}
                        onChange={e => setCohortSem(Number(e.target.value))}
                        style={{ width: '100%', padding: '8px 12px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 13 }}
                      >
                        <option value={1}>Semester 1</option>
                        <option value={2}>Semester 2</option>
                        <option value={3}>Semester 3</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--ink-faint)', marginBottom: 6 }}>COHORT / CLASS GROUP NAME (OPTIONAL)</label>
                    <input
                      type="text"
                      placeholder="e.g. Class of 2026 / Group A"
                      value={cohortName}
                      onChange={e => setCohortName(e.target.value)}
                      style={{ width: '100%', padding: '8px 12px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 13 }}
                    />
                  </div>

                  <div style={{ padding: '12px', background: 'var(--panel-2)', borderRadius: 2, border: '1px solid var(--line-soft)' }}>
                    <div style={{ fontSize: 12, color: 'var(--ink-dim)' }}>
                      Selected Students: <strong style={{ color: 'var(--teal)' }}>{selectedStudentIds.length}</strong>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={cohortSubmitting || selectedStudentIds.length === 0}
                    style={{
                      marginTop: 8,
                      background: 'var(--teal)',
                      color: '#000',
                      border: 'none',
                      padding: '10px',
                      borderRadius: 2,
                      fontWeight: 600,
                      cursor: 'pointer',
                      opacity: selectedStudentIds.length === 0 ? 0.5 : 1
                    }}
                  >
                    {cohortSubmitting ? 'Assigning...' : `Assign ${selectedStudentIds.length} Student(s)`}
                  </button>
                </form>
              </div>

              {/* Student Selector Table */}
              <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 4, padding: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                  <h3 style={{ fontSize: 15, fontFamily: 'var(--display)' }}>Select Students</h3>
                  <input
                    type="text"
                    placeholder="Search by ID, name or email..."
                    value={studentSearch}
                    onChange={e => setStudentSearch(e.target.value)}
                    style={{ padding: '6px 12px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 12, width: 240 }}
                  />
                </div>

                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--line)', color: 'var(--ink-faint)', textAlign: 'left' }}>
                      <th style={{ padding: '8px 12px', width: 40 }}>
                        <input
                          type="checkbox"
                          checked={filteredStudents.length > 0 && selectedStudentIds.length === filteredStudents.length}
                          onChange={toggleSelectAllStudents}
                        />
                      </th>
                      <th style={{ padding: '8px 12px' }}>Student ID / Reg</th>
                      <th style={{ padding: '8px 12px' }}>Name</th>
                      <th style={{ padding: '8px 12px' }}>Current Enrollment</th>
                      <th style={{ padding: '8px 12px' }}>Cohort</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStudents.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: 24, textAlign: 'center', color: 'var(--ink-faint)' }}>
                          No students match search filter.
                        </td>
                      </tr>
                    ) : (
                      filteredStudents.map(s => {
                        const isChecked = selectedStudentIds.includes(s.id);
                        return (
                          <tr
                            key={s.id}
                            onClick={() => toggleStudentSelect(s.id)}
                            style={{
                              borderBottom: '1px solid var(--line-soft)',
                              cursor: 'pointer',
                              background: isChecked ? 'rgba(31, 169, 142, 0.08)' : 'transparent'
                            }}
                          >
                            <td style={{ padding: '10px 12px' }}>
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {}} // Handled by tr onClick
                              />
                            </td>
                            <td style={{ padding: '10px 12px', fontFamily: 'var(--mono)', color: 'var(--amber)' }}>{s.username}</td>
                            <td style={{ padding: '10px 12px' }}>{s.first_name} {s.last_name}</td>
                            <td style={{ padding: '10px 12px', color: 'var(--ink-dim)', fontSize: 12 }}>
                              {s.email}
                            </td>
                            <td style={{ padding: '10px 12px' }}>
                              <span style={{ background: 'var(--panel-2)', padding: '2px 6px', borderRadius: 4, fontSize: 11, color: 'var(--ink-dim)' }}>
                                Active
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: LECTURER ALLOCATIONS */}
          {activeTab === 'lecturers' && (
            <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 24 }}>
              {/* Allocation Form */}
              <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 4, padding: 20, height: 'fit-content' }}>
                <h3 style={{ fontSize: 15, marginBottom: 16, fontFamily: 'var(--display)' }}>Allocate Units to Lecturer</h3>
                <form onSubmit={handleAssignLecturerUnits} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--ink-faint)', marginBottom: 6 }}>SELECT LECTURER</label>
                    <select
                      value={allocLecturerId}
                      onChange={e => setAllocLecturerId(e.target.value ? Number(e.target.value) : '')}
                      style={{ width: '100%', padding: '8px 12px', background: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)', borderRadius: 2, fontSize: 13 }}
                    >
                      <option value="">-- Choose Lecturer --</option>
                      {lecturers.map(l => (
                        <option key={l.id} value={l.id}>{l.first_name} {l.last_name} ({l.username})</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--ink-faint)', marginBottom: 6 }}>SELECT UNITS TO ASSIGN</label>
                    <div style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 2, background: 'var(--bg)', padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {units.map(u => {
                        const isChecked = allocSelectedUnitIds.includes(u.id);
                        return (
                          <label
                            key={u.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              fontSize: 12,
                              padding: '4px 6px',
                              cursor: 'pointer',
                              borderRadius: 2,
                              background: isChecked ? 'var(--panel-2)' : 'transparent'
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => {
                                setAllocSelectedUnitIds(prev =>
                                  prev.includes(u.id) ? prev.filter(x => x !== u.id) : [...prev, u.id]
                                );
                              }}
                            />
                            <strong style={{ fontFamily: 'var(--mono)', color: 'var(--teal)' }}>{u.code}</strong>
                            <span>{u.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={allocSubmitting || !allocLecturerId || allocSelectedUnitIds.length === 0}
                    style={{
                      marginTop: 8,
                      background: 'var(--amber)',
                      color: '#000',
                      border: 'none',
                      padding: '10px',
                      borderRadius: 2,
                      fontWeight: 600,
                      cursor: 'pointer',
                      opacity: (!allocLecturerId || allocSelectedUnitIds.length === 0) ? 0.5 : 1
                    }}
                  >
                    {allocSubmitting ? 'Allocating...' : `Assign ${allocSelectedUnitIds.length} Unit(s)`}
                  </button>
                </form>
              </div>

              {/* Current Lecturer Allocations */}
              <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 4, padding: 20 }}>
                <h3 style={{ fontSize: 15, marginBottom: 16, fontFamily: 'var(--display)' }}>Current Lecturer Unit Assignments ({lecturerAssignments.length})</h3>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--line)', color: 'var(--ink-faint)', textAlign: 'left' }}>
                      <th style={{ padding: '8px 12px' }}>Lecturer</th>
                      <th style={{ padding: '8px 12px' }}>Assigned Unit</th>
                      <th style={{ padding: '8px 12px' }}>Unit Title</th>
                      <th style={{ padding: '8px 12px', textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lecturerAssignments.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ padding: 24, textAlign: 'center', color: 'var(--ink-faint)' }}>
                          No lecturer unit assignments recorded yet.
                        </td>
                      </tr>
                    ) : (
                      lecturerAssignments.map(a => (
                        <tr key={a.id} style={{ borderBottom: '1px solid var(--line-soft)' }}>
                          <td style={{ padding: '12px', fontWeight: 500 }}>
                            <div>{a.lecturer_name}</div>
                            <div style={{ fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--ink-faint)' }}>@{a.lecturer_username}</div>
                          </td>
                          <td style={{ padding: '12px', fontFamily: 'var(--mono)', color: 'var(--teal)', fontWeight: 600 }}>{a.unit_code}</td>
                          <td style={{ padding: '12px', color: 'var(--ink-dim)' }}>{a.unit_name}</td>
                          <td style={{ padding: '12px', textAlign: 'right' }}>
                            <button
                              onClick={() => handleRemoveLecturerUnit(a.id)}
                              style={{ background: 'transparent', border: 'none', color: 'var(--rust)', cursor: 'pointer', fontSize: 12 }}
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
