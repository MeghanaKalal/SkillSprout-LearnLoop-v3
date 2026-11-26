/** Indexes that back the paginated, filterable course catalog. */
module.exports = {
  up(db) {
    db.exec(`
CREATE INDEX IF NOT EXISTS idx_courses_semester_title ON courses(semester, title);
CREATE INDEX IF NOT EXISTS idx_courses_level ON courses(level);
CREATE INDEX IF NOT EXISTS idx_enrollments_course ON enrollments(course_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_user_completed ON enrollments(user_id, completed_at);`);
  }
};
