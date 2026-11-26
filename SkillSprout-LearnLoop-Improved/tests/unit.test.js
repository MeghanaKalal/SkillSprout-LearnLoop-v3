const { createLogger, redact } = require('../backend/utils/logger');
const { createStore } = require('../frontend/js/store');
const { simulateGoalChange, GOALS } = require('../backend/services/roadmap');

describe('Structured logger', () => {
  const originalLevel = process.env.LOG_LEVEL;
  beforeEach(() => { process.env.LOG_LEVEL = 'debug'; });
  afterAll(() => { if (originalLevel === undefined) delete process.env.LOG_LEVEL; else process.env.LOG_LEVEL = originalLevel; });

  test('emits one JSON line with level, message, timestamp and context', () => {
    const lines = []; const log = createLogger({ service: 't' }, line => lines.push(line));
    log.info('hello', { userId: 7 });
    const entry = JSON.parse(lines[0]);
    expect(entry).toMatchObject({ level: 'info', msg: 'hello', service: 't', userId: 7 });
    expect(new Date(entry.time).toString()).not.toBe('Invalid Date');
  });
  test('child loggers inherit context', () => {
    const lines = []; const log = createLogger({}, line => lines.push(line)).child({ requestId: 'r1' });
    log.warn('careful');
    expect(JSON.parse(lines[0]).requestId).toBe('r1');
  });
  test('redacts secrets and serialises errors', () => {
    const out = redact({ password: 'x', nested: { token: 'y', ok: 1 }, error: new Error('bad') });
    expect(out.password).toBe('[REDACTED]');
    expect(out.nested).toEqual({ token: '[REDACTED]', ok: 1 });
    expect(out.error.message).toBe('bad');
  });
  test('respects LOG_LEVEL', () => {
    process.env.LOG_LEVEL = 'error';
    const lines = []; const log = createLogger({}, line => lines.push(line));
    log.info('skipped'); log.error('kept');
    expect(lines).toHaveLength(1);
  });
});

describe('Reactive store', () => {
  test('notifies only subscribers whose slice changed', () => {
    const store = createStore({ a: 1, b: 1 }); let aCalls = 0; let bCalls = 0;
    store.subscribe(['a'], () => aCalls++); store.subscribe(['b'], () => bCalls++);
    store.set({ a: 2 }); store.set({ a: 2 });
    expect([aCalls, bCalls]).toEqual([1, 0]);
  });
  test('supports functional updates and unsubscribe', () => {
    const store = createStore({ n: 0 }); let calls = 0;
    const off = store.subscribe(['n'], () => calls++);
    store.set(state => ({ n: state.n + 1 })); off(); store.set({ n: 5 });
    expect(store.get().n).toBe(5); expect(calls).toBe(1);
  });
});

describe('Goal simulation service', () => {
  const courses = [
    { id: 'A1', credits: 3, semester: 1, prerequisites: [], tracks: [] },
    { id: 'W1', credits: 4, semester: 2, prerequisites: ['A1'], tracks: ['Full-Stack Web Development'] },
    { id: 'D1', credits: 4, semester: 2, prerequisites: ['A1'], tracks: ['Data Science'] }
  ];
  test('reports added, removed and kept courses plus carried-over credits', () => {
    const sim = simulateGoalChange(courses, 'Full-Stack Web Development', 'Data Science', ['A1']);
    expect(sim.added.map(course => course.id)).toEqual(['D1']);
    expect(sim.removed.map(course => course.id)).toEqual(['W1']);
    expect(sim.kept).toBe(1);
    expect(sim.simulated.completedCredits).toBe(3);
  });
  test('rejects goals outside the supported list', () => {
    expect(GOALS).toContain('Data Science');
    expect(() => simulateGoalChange(courses, 'Data Science', 'Nope')).toThrow(RangeError);
  });
});

describe('Goal selection', () => {
  const { selectForGoal, topologicalSort } = require('../backend/services/roadmap');
  test('pulls in prerequisites that sit outside the chosen track', () => {
    const courses = [
      { id: 'F1', credits: 3, semester: 1, prerequisites: [], tracks: [] },
      { id: 'AI', credits: 3, semester: 2, prerequisites: ['F1'], tracks: ['Artificial Intelligence'] },
      { id: 'DS', credits: 3, semester: 3, prerequisites: ['AI'], tracks: ['Data Science'] }
    ];
    const picked = selectForGoal(courses, 'Data Science').map(course => course.id);
    expect(picked).toEqual(['F1', 'AI', 'DS']);
    expect(topologicalSort(selectForGoal(courses, 'Data Science'), { strictPrerequisites: true }).map(course => course.id)).toEqual(['F1', 'AI', 'DS']);
  });
});
