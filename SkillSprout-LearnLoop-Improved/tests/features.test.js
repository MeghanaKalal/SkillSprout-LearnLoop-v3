process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-jwt-signing';
process.env.DATABASE_FILE = ':memory:';
process.env.ADMIN_NAME = 'Test Admin';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'AdminPassword123!';
const request = require('supertest');
const app = require('../backend/app');
const db = require('../backend/database/db');
let token;
const auth = () => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  const res = await request(app).post('/api/auth/register').send({ name: 'Feature Student', email: 'feature@test.local', password: 'StudentPass123' });
  token = res.body.token;
});
afterAll(() => db.close());

describe('Course catalog pagination', () => {
  test('returns the first page with pagination metadata', async () => {
    const res = await request(app).get('/api/courses?page=1&limit=5').set(auth());
    expect(res.status).toBe(200);
    expect(res.body.courses).toHaveLength(5);
    const { pagination } = res.body;
    expect(pagination).toMatchObject({ page: 1, limit: 5, hasMore: true });
    expect(pagination.total).toBeGreaterThan(5);
    expect(pagination.totalPages).toBe(Math.ceil(pagination.total / 5));
  });
  test('pages do not overlap and the last page reports hasMore=false', async () => {
    const first = await request(app).get('/api/courses?page=1&limit=5').set(auth());
    const second = await request(app).get('/api/courses?page=2&limit=5').set(auth());
    const ids = new Set(first.body.courses.map(course => course.id));
    expect(second.body.courses.every(course => !ids.has(course.id))).toBe(true);
    const last = await request(app).get(`/api/courses?page=${first.body.pagination.totalPages}&limit=5`).set(auth());
    expect(last.body.pagination.hasMore).toBe(false);
  });
  test('defaults to 12 per page', async () => {
    const res = await request(app).get('/api/courses').set(auth());
    expect(res.body.pagination.limit).toBe(12);
    expect(res.body.courses.length).toBeLessThanOrEqual(12);
  });
  test('filters by level and semester on the server', async () => {
    const res = await request(app).get('/api/courses?level=Beginner&semester=1&limit=50').set(auth());
    expect(res.status).toBe(200);
    expect(res.body.courses.every(course => course.level === 'Beginner' && course.semester === 1)).toBe(true);
  });
  test('searches by keyword and treats LIKE wildcards literally', async () => {
    const res = await request(app).get('/api/courses?q=Python').set(auth());
    expect(res.body.courses.length).toBeGreaterThan(0);
    const wildcard = await request(app).get('/api/courses?q=%25').set(auth());
    expect(wildcard.body.courses).toHaveLength(0);
  });
  test('rejects invalid paging and filter values', async () => {
    for (const query of ['page=0', 'page=abc', 'limit=0', 'limit=500', 'level=Expert', 'semester=99']) {
      const res = await request(app).get(`/api/courses?${query}`).set(auth());
      expect(res.status).toBe(400);
    }
  });
});

describe('Simulation mode', () => {
  test('previews another goal without saving it', async () => {
    const res = await request(app).get('/api/courses/roadmap/simulate?goal=Data%20Science').set(auth());
    expect(res.status).toBe(200);
    const sim = res.body.simulation;
    expect(sim.simulatedGoal).toBe('Data Science');
    expect(sim.simulated.totalCourses).toBe(sim.courses.length);
    expect(sim.current).toHaveProperty('totalCredits');
    const me = await request(app).get('/api/auth/me').set(auth());
    expect(me.body.user.goal).not.toBe(undefined);
    expect(me.body.user.goal).toBe(sim.currentGoal);
  });
  test('simulated roadmap respects prerequisite order', async () => {
    const res = await request(app).get('/api/courses/roadmap/simulate?goal=Artificial%20Intelligence').set(auth());
    const order = res.body.simulation.courses.map(course => course.id);
    for (const course of res.body.simulation.courses) {
      for (const prerequisite of course.prerequisites.filter(id => order.includes(id))) {
        expect(order.indexOf(prerequisite)).toBeLessThan(order.indexOf(course.id));
      }
    }
  });
  test('rejects unknown goals and unauthenticated calls', async () => {
    expect((await request(app).get('/api/courses/roadmap/simulate?goal=Astrology').set(auth())).status).toBe(400);
    expect((await request(app).get('/api/courses/roadmap/simulate')).status).toBe(401);
  });
});

describe('API documentation and request tracing', () => {
  test('serves the OpenAPI spec covering every route group', async () => {
    const res = await request(app).get('/api/docs/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toMatch(/^3\./);
    for (const path of ['/auth/login', '/courses', '/courses/roadmap/simulate', '/progress/{courseId}/enroll']) expect(res.body.paths).toHaveProperty(path);
  });
  test('serves the Swagger UI page', async () => {
    const res = await request(app).get('/api/docs');
    expect(res.status).toBe(200);
    expect(res.text).toContain('swagger-ui');
  });
  test('adds an X-Request-Id header and honours an incoming one', async () => {
    const generated = await request(app).get('/api/health');
    expect(generated.headers['x-request-id']).toBeTruthy();
    const echoed = await request(app).get('/api/health').set('X-Request-Id', 'trace-123');
    expect(echoed.headers['x-request-id']).toBe('trace-123');
  });
  test('progress endpoint includes course details for the reactive UI', async () => {
    await request(app).post('/api/progress/WD101/enroll').set(auth());
    const res = await request(app).get('/api/progress').set(auth());
    if (res.body.enrollments.length) expect(res.body.enrollments[0]).toHaveProperty('title');
  });
});

describe('Database migrations', () => {
  test('records every migration once and is idempotent', () => {
    const { migrate, loadMigrations } = require('../backend/database/migrate');
    const versions = db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map(row => row.version);
    expect(versions).toEqual(loadMigrations().map(migration => migration.version));
    expect(migrate(db)).toEqual([]);
  });
  test('rolls back a failing migration and does not record it', () => {
    const { migrate } = require('../backend/database/migrate');
    const bad = { version: 999, name: '999_bad', up(database) { database.exec('CREATE TABLE temp_bad (id INTEGER)'); throw new Error('boom'); } };
    expect(() => migrate(db, [bad])).toThrow('boom');
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name='temp_bad'").get()).toBeUndefined();
    expect(db.prepare('SELECT 1 FROM schema_migrations WHERE version=999').get()).toBeUndefined();
  });
  test('rejects duplicate migration versions', () => {
    const { migrate } = require('../backend/database/migrate');
    const same = { version: 998, name: 'a', up() {} };
    expect(() => migrate(db, [same, { ...same, name: 'b' }])).toThrow(/Duplicate/);
  });
});
