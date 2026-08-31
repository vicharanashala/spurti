import { describe, it, expect, beforeAll } from 'vitest';
import {
  getTeacherToken,
  getDemoCourseId,
  getStudentToken,
  getStudent2Token,
} from './helpers.js';

const API = 'http://localhost:4000';

async function api(method, path, token, body) {
  const opts = {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
  };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${API}${path}`, opts);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`API ${method} ${path} failed: ${res.status} ${text}`);
  }
  return res.json();
}

let teacherToken, courseId;

beforeAll(async () => {
  teacherToken = await getTeacherToken();
  courseId = await getDemoCourseId();
});

describe('FAQ connector', () => {
  it('GET connector config (unconfigured)', async () => {
    const d = await api('GET', `/api/courses/${courseId}/connectors/faq`, teacherToken);
    expect(d.connector).toBeDefined();
    expect(d.connector.type).toBe('faq');
  });

  it('PUT connector config', async () => {
    const d = await api('PUT', `/api/courses/${courseId}/connectors/faq`, teacherToken, {
      enabled: true,
      config: {
        portalUrl: 'https://samagama.in',
        batchId: '6a442882bec7d41fab5da7f2',
        batchLabel: 'Monsoonship',
      },
    });
    expect(d.connector.enabled).toBe(true);
    expect(d.connector.config.batchId).toBe('6a442882bec7d41fab5da7f2');
    expect(d.connector.config.batchLabel).toBe('Monsoonship');
  });

  it('POST sync (live)', async () => {
    const d = await api('POST', `/api/courses/${courseId}/connectors/faq/sync`, teacherToken, {});
    expect(d.postsProcessed).toBeGreaterThan(0);
    expect(d.awarded).toBeGreaterThan(0);
    expect(d.totalSp).toBeGreaterThan(0);
    expect(d.unmatched).toBeInstanceOf(Array);
  });

  it('GET teacher results for FAQ activity', async () => {
    const acts = await api('GET', `/api/courses/${courseId}/activities?type=faq`, teacherToken);
    const faqAct = acts.items.find((a) => a.type === 'faq');
    expect(faqAct).toBeDefined();

    const results = await api('GET', `/api/courses/${courseId}/activities/${faqAct._id}/results`, teacherToken);
    expect(results.items.length).toBeGreaterThan(0);
    expect(results.items[0].postsCount).toBeDefined();
    expect(results.items[0].awardedSp).toBeDefined();
  });

  it('GET student /results/me', async () => {
    const studentToken = await getStudentToken();
    const acts = await api('GET', `/api/courses/${courseId}/activities?type=faq`, teacherToken);
    const faqAct = acts.items.find((a) => a.type === 'faq');
    expect(faqAct).toBeDefined();

    const results = await api('GET', `/api/courses/${courseId}/activities/${faqAct._id}/results/me`, studentToken);
    // student1 may or may not have results (depends on roster match)
    expect(results.items).toBeInstanceOf(Array);
  });

  it('PUT toggle enabled off', async () => {
    const d = await api('PUT', `/api/courses/${courseId}/connectors/faq`, teacherToken, {
      enabled: false,
    });
    expect(d.connector.enabled).toBe(false);
  });

  it('POST sync with offline JSON payload', async () => {
    // Re-enable
    await api('PUT', `/api/courses/${courseId}/connectors/faq`, teacherToken, {
      enabled: true,
      config: {
        portalUrl: 'https://samagama.in',
        batchId: '6a442882bec7d41fab5da7f2',
        batchLabel: 'Monsoonship Offline',
      },
    });

    const payload = {
      posts: [
        {
          author: { name: 'NANDIKA GUPTA' },
          upvotes: [{ _id: '1' }, { _id: '2' }],
          comments: [
            {
              author: { name: 'bolisetty jayani' },
              body: 'great question',
              upvotes: [{ _id: '3' }],
              verified: true,
            },
          ],
        },
      ],
    };
    const d = await api('POST', `/api/courses/${courseId}/connectors/faq/sync`, teacherToken, payload);
    expect(d.postsProcessed).toBe(1);
    expect(d.awarded).toBeGreaterThanOrEqual(0);
  });

  it('plugin appears in /plugins catalog', async () => {
    const d = await api('GET', '/api/plugins', teacherToken);
    const faq = d.plugins.find((p) => p.type === 'faq');
    expect(faq).toBeDefined();
    expect(faq.kind).toBe('connector');
    expect(faq.name).toContain('FAQ');
  });

  it('FAQ module in module catalog', async () => {
    const d = await api('GET', '/api/modules', teacherToken);
    const faq = d.modules.find((m) => m.key === 'faq');
    expect(faq).toBeDefined();
    expect(faq.needsConnector).toBe(true);
    expect(faq.status).toBe('available');
  });
});
