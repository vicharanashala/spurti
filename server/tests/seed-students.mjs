// Seed 5 test students and enroll them in the first LTI course.
//
// Prerequisites: API running on localhost:4000, at least one LTI-launched course exists.
// Run: node tests/seed-students.mjs

const API = process.env.API ?? 'http://localhost:4000';

const STUDENTS = [
  { name: 'Alice Johnson',  email: 'alice@test.local',   password: 'test1234' },
  { name: 'Bob Smith',      email: 'bob@test.local',     password: 'test1234' },
  { name: 'Carol Davis',    email: 'carol@test.local',   password: 'test1234' },
  { name: 'David Wilson',   email: 'david@test.local',   password: 'test1234' },
  { name: 'Eve Martinez',   email: 'eve@test.local',     password: 'test1234' },
];

async function json(res) { return res.json(); }

async function register(s) {
  const res = await fetch(`${API}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: s.name, email: s.email, password: s.password, role: 'student' }),
  });
  if (res.status === 201) {
    const data = await res.json();
    console.log(`  ✔ registered ${s.email} (${data.user._id})`);
    return data.user;
  }
  if (res.status === 409) {
    // Already exists — log in instead
    const loginRes = await fetch(`${API}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: s.email, password: s.password }),
    });
    const data = await loginRes.json();
    console.log(`  → ${s.email} already exists, logged in (${data.user._id})`);
    return data.user;
  }
  console.log(`  ✖ failed to register ${s.email}: ${res.status}`);
  const body = await res.text();
  console.log(`    ${body}`);
  return null;
}

async function getTeacherToken() {
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@spengine.local', password: 'admin12345' }),
  });
  const data = await res.json();
  return data.accessToken;
}

async function findCourse(token) {
  const res = await fetch(`${API}/api/courses`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  const courses = data.items ?? data;
  if (!courses.length) {
    console.log('No courses found. Launch an LTI course first.');
    process.exit(1);
  }
  return courses[0];
}

async function enrollStudents(token, courseId, emails) {
  const res = await fetch(`${API}/api/courses/${courseId}/members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ emails, role: 'student' }),
  });
  const data = await res.json();
  console.log(`\n  Enrollment result:`);
  console.log(`    Enrolled: ${data.enrolled?.length ?? 0}`);
  console.log(`    Already member: ${data.alreadyMember?.length ?? 0}`);
  console.log(`    Not found: ${data.notFound?.length ?? 0}`);
  return data;
}

async function listMembers(token, courseId) {
  const res = await fetch(`${API}/api/courses/${courseId}/members`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  console.log(`\n  Current members (${data.total ?? data.items?.length ?? 0}):`);
  for (const m of data.items ?? []) {
    console.log(`    - ${m.userId?.name ?? m.userId} (${m.userId?.email ?? ''}) [${m.role}]`);
  }
}

async function main() {
  console.log('Spurti-Points — seed 5 test students\n');

  // 1. Register students
  console.log('Registering students...');
  const users = [];
  for (const s of STUDENTS) {
    const u = await register(s);
    if (u) users.push(u);
  }

  // 2. Get teacher/admin token and find the LTI course
  console.log('\nFinding LTI course...');
  const token = await getTeacherToken();
  const course = await findCourse(token);
  console.log(`  ✔ Course: ${course.title} (${course._id})`);

  // 3. Enroll all students
  console.log('\nEnrolling students...');
  const emails = STUDENTS.map((s) => s.email);
  await enrollStudents(token, course._id, emails);

  // 4. List final members
  await listMembers(token, course._id);

  console.log('\nDone! Students can log in at http://localhost:5173 with:');
  for (const s of STUDENTS) {
    console.log(`  ${s.email} / ${s.password}`);
  }
  console.log(`\nOr launch via LTI as any student from the mock LMS.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
