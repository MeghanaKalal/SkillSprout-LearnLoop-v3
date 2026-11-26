const express = require('express');
const db = require('../database/db');
const { authenticate, allowRoles } = require('../middleware/auth');
const { topologicalSort, selectForGoal, simulateGoalChange, GOALS } = require('../services/roadmap');
const allowedTracks = ['Full-Stack Web Development','Artificial Intelligence','Data Science'];
const router = express.Router();
const parse = row => ({ ...row, skills: JSON.parse(row.skills), prerequisites: JSON.parse(row.prerequisites), tracks: JSON.parse(row.tracks) });
const escapeLike = value => value.replace(/[\\%_]/g, char => `\\${char}`);
const MAX_PAGE_SIZE = 50;

/** Paginated, filterable catalog: GET /api/courses?page=1&limit=12&q=&level=&semester= */
router.get('/', authenticate, (req, res) => {
  const page = Number.parseInt(req.query.page ?? '1', 10);
  const limit = Number.parseInt(req.query.limit ?? '12', 10);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE) {
    return res.status(400).json({ error: `page must be 1 or more and limit must be between 1 and ${MAX_PAGE_SIZE}.` });
  }
  const where = []; const params = [];
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
  if (q) {
    const like = `%${escapeLike(q)}%`;
    where.push("(id LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' OR skills LIKE ? ESCAPE '\\')");
    params.push(like, like, like, like);
  }
  if (req.query.level && req.query.level !== 'all') {
    if (!['Beginner', 'Intermediate', 'Advanced'].includes(req.query.level)) return res.status(400).json({ error: 'Unknown level filter.' });
    where.push('level = ?'); params.push(req.query.level);
  }
  if (req.query.semester && req.query.semester !== 'all') {
    const semester = Number.parseInt(req.query.semester, 10);
    if (!Number.isInteger(semester) || semester < 1 || semester > 8) return res.status(400).json({ error: 'Semester filter must be between 1 and 8.' });
    where.push('semester = ?'); params.push(semester);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM courses ${clause}`).get(...params).n;
  const rows = db.prepare(`SELECT * FROM courses ${clause} ORDER BY semester, title LIMIT ? OFFSET ?`).all(...params, limit, (page - 1) * limit);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  res.json({ courses: rows.map(parse), pagination: { page, limit, total, totalPages, hasMore: page < totalPages } });
});
router.get('/roadmap', authenticate, (req, res) => {
  const user = db.prepare('SELECT goal FROM users WHERE id=?').get(req.user.id);
  const all = db.prepare('SELECT * FROM courses').all().map(parse);
  try { res.json({ courses: topologicalSort(selectForGoal(all, user.goal), { strictPrerequisites: true }) }); }
  catch (error) { req.log?.error('roadmap generation failed', { error }); res.status(500).json({ error: 'The course prerequisite map needs attention.' }); }
});
/** Simulation mode: preview the roadmap for another career goal. Nothing is saved. */
router.get('/roadmap/simulate', authenticate, (req, res) => {
  const goal = req.query.goal;
  if (typeof goal !== 'string' || !GOALS.includes(goal)) return res.status(400).json({ error: `Choose one of: ${GOALS.join(', ')}.` });
  const user = db.prepare('SELECT goal FROM users WHERE id=?').get(req.user.id);
  const all = db.prepare('SELECT * FROM courses').all().map(parse);
  const completed = db.prepare('SELECT course_id FROM enrollments WHERE user_id=? AND completed_at IS NOT NULL').all(req.user.id).map(row => row.course_id);
  try { res.json({ simulation: simulateGoalChange(all, user.goal, goal, completed) }); }
  catch (error) { req.log?.error('simulation failed', { error }); res.status(500).json({ error: 'The course prerequisite map needs attention.' }); }
});
router.post('/', authenticate, allowRoles('faculty','admin'), (req, res) => {
  const { id, title, credits, level, semester, skills, description, prerequisites = [], tracks } = req.body || {};
  if (typeof id !== 'string' || !/^[A-Z0-9_-]{3,12}$/.test(id) || typeof title !== 'string' || title.trim().length < 3 || title.length > 100) return res.status(400).json({ error: 'Enter a valid course code and title.' });
  if (!Number.isInteger(credits) || credits < 1 || credits > 10 || !['Beginner','Intermediate','Advanced'].includes(level) || !Number.isInteger(semester) || semester < 1 || semester > 8) return res.status(400).json({ error: 'Check the course credits, level and semester.' });
  if (typeof description !== 'string' || description.trim().length < 10 || description.length > 500 || !Array.isArray(skills) || skills.length < 1 || skills.length > 12 || !skills.every(skill => typeof skill === 'string' && skill.trim().length > 0 && skill.length <= 40) || !Array.isArray(prerequisites) || prerequisites.length > 20 || !prerequisites.every(value => typeof value === 'string' && /^[A-Z0-9_-]{3,12}$/.test(value)) || !Array.isArray(tracks) || tracks.length < 1 || tracks.length > 3 || !tracks.every(track => allowedTracks.includes(track))) return res.status(400).json({ error: 'Course description, skills, prerequisites or tracks are not valid.' });
  const existing = db.prepare('SELECT * FROM courses').all().map(parse);
  const knownIds = new Set(existing.map(course => course.id));
  if (prerequisites.some(prerequisite => !knownIds.has(prerequisite))) return res.status(400).json({ error: 'Every prerequisite must refer to an existing course.' });
  try {
    topologicalSort([...existing, { id, prerequisites }], { strictPrerequisites: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  try {
    db.prepare(`INSERT INTO courses (id,title,credits,level,semester,skills,description,prerequisites,tracks) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(id, title.trim(), credits, level, semester, JSON.stringify(skills.map(skill => skill.trim())), description.trim(), JSON.stringify(prerequisites), JSON.stringify(tracks));
    res.status(201).json({ course: parse(db.prepare('SELECT * FROM courses WHERE id=?').get(id)) });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') return res.status(409).json({ error: 'That course code is already in use.' });
    res.status(400).json({ error: 'Could not save this course. Check that its prerequisites exist.' });
  }
});
router.delete('/:id', authenticate, allowRoles('admin'), (req, res) => {
  const result = db.prepare('DELETE FROM courses WHERE id=?').run(req.params.id);
  if (!result.changes) return res.status(404).json({ error: 'Course not found.' });
  res.json({ message: 'Course removed.' });
});
module.exports = router;
