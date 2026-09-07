import { describe, it, expect, beforeAll } from 'vitest';
import { getTeacherToken, getDemoCourseId, getStudentToken } from './helpers.js';

const API = 'http://localhost:4000';

async function api(method, path, token, body) {
  const opts = {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body instanceof FormData ? {} : body ? { 'Content-Type': 'application/json' } : {}),
    },
  };
  if (body instanceof FormData) opts.body = body;
  else if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${API}${path}`, opts);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`API ${method} ${path} failed: ${res.status} ${text}`);
  }
  return res.json();
}

let teacherToken, courseId, studentToken;

// Build a FormData upload for the CSV ingest endpoint.
function csvUpload(csvText, filename) {
  const fd = new FormData();
  fd.append('mode', 'csv');
  fd.append('file', new Blob([csvText], { type: 'text/csv' }), filename);
  return fd;
}

beforeAll(async () => {
  teacherToken = await getTeacherToken();
  courseId = await getDemoCourseId();
  studentToken = await getStudentToken();
});

// Create a fresh exit-ticket activity owned by the teacher (self-contained test fixture).
async function createExitTicket({ config }) {
  const d = await api('POST', `/api/courses/${courseId}/activities`, teacherToken, {
    type: 'exitTicket',
    title: `E2E Exit Ticket ${Date.now()}`,
    config,
  });
  const list = await api('GET', `/api/courses/${courseId}/activities?type=exitTicket`, teacherToken);
  return list.items.find((a) => a.title === d.activity.title && a._id === d.activity._id) ?? d.activity;
}

describe('Exit ticket CSV ingest', () => {
  // Issue #1: CSV import was throwing after writing rows (result.upserted missing on
  // Mongoose 8 bulkWrite), so SP was never awarded and permanently lost. The fixed ingest
  // must award SP for newly inserted rows and return a valid summary without throwing.
  it('csv import awards SP and is idempotent on re-import (bug #1)', async () => {
    const activity = await createExitTicket({
      config: { questions: [{ prompt: 'What did you learn?', type: 'text' }], spPerTicket: 5, allowMultiple: false, maxResponses: 5 },
    });

    const csv = 'email,What did you learn?\nstudent1@spengine.local,lesson A\nstudent2@spengine.local,lesson B\n';
    const first = await api('POST', `/api/courses/${courseId}/activities/${activity._id}/ingest`, teacherToken, csvUpload(csv, 'r.csv'));
    expect(first.transactionsPosted).toBeGreaterThanOrEqual(2);
    expect(first.spDeltaApplied).toBe(10);
    expect(first.matched).toBeGreaterThanOrEqual(2);

    // Re-import the SAME export: no new rows => no new SP (idempotent, no double pay).
    const second = await api('POST', `/api/courses/${courseId}/activities/${activity._id}/ingest`, teacherToken, csvUpload(csv, 'r.csv'));
    expect(second.transactionsPosted).toBe(0);
    expect(second.spDeltaApplied).toBe(0);
  });

  // Issue #3: with allowMultiple=false a student must earn for at most ONE row even if the
  // export contains several distinct snapshots for that student.
  it('csv does not over-pay a student when allowMultiple=false (bug #3)', async () => {
    const config = { questions: [{ prompt: 'Reflection', type: 'text' }], spPerTicket: 5, allowMultiple: false, maxResponses: 100 };
    const activity = await createExitTicket({ config });

    // Three distinct rows map to student1 in one import.
    const csv = [
      'email,Reflection',
      'student1@spengine.local,day 1',
      'student1@spengine.local,day 2',
      'student1@spengine.local,day 3',
    ].join('\n');

    const d = await api('POST', `/api/courses/${courseId}/activities/${activity._id}/ingest`, teacherToken, csvUpload(csv, 'r.csv'));
    // Only one student was rewarded, for their first row.
    expect(d.transactionsPosted).toBe(1);
    expect(d.spDeltaApplied).toBe(5);
  });

  // Issue #2: allowMultiple is enforced atomically via the responseCounts counter — a student
  // cannot submit more than maxResponses times even under concurrency.
  it('in-app submissions respect maxResponses cap (bug #2)', async () => {
    const config = { questions: [{ prompt: 'Rating', type: 'rating' }], spPerTicket: 2, allowMultiple: true, maxResponses: 3 };
    const activity = await createExitTicket({ config });

    const submit = (value) =>
      fetch(`${API}/api/courses/${courseId}/activities/${activity._id}/exit-ticket/submit`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers: { Rating: value } }),
      });

    // Fire 6 concurrent submissions; at most 3 may succeed (each earns SP), the rest 400.
    const results = await Promise.all([1, 2, 3, 4, 5, 6].map((v) => submit(v % 5 || 1)));
    const ok = results.filter((r) => r.status === 201);
    const bad = results.filter((r) => r.status === 400);

    expect(ok.length).toBeGreaterThanOrEqual(1);
    expect(ok.length).toBeLessThanOrEqual(3);
    expect(bad.length).toBeGreaterThanOrEqual(3);
  });

  // Issue #4: ratings outside 1..5 are rejected with a validation error.
  it('rejects out-of-range rating and oversized text (bug #4)', async () => {
    const config = { questions: [{ prompt: 'Rate', type: 'rating' }, { prompt: 'Notes', type: 'text' }], spPerTicket: 1, allowMultiple: false, maxResponses: 1 };
    const activity = await createExitTicket({ config });

    const submit = async (answers) => {
      const res = await fetch(`${API}/api/courses/${courseId}/activities/${activity._id}/exit-ticket/submit`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      });
      return res.status;
    };

    // Rating 6 is invalid.
    const rating = await submit({ Rate: 6, Notes: 'fine' });
    expect(rating).toBe(400);

    // Rating 3.5 (non-integer) is invalid.
    const frac = await submit({ Rate: 3.5, Notes: 'fine' });
    expect(frac).toBe(400);

    // Oversized text is invalid.
    const huge = await submit({ Rate: 3, Notes: 'x'.repeat(2500) });
    expect(huge).toBe(400);
  });
});
