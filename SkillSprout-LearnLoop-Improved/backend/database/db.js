const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const seedCourses = require('./seedCourses');
const { migrate } = require('./migrate');

const file = process.env.DATABASE_FILE || path.join(__dirname, 'skillsprout.sqlite');
if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
const db = new Database(file);
db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');

migrate(db);

const insertCourse = db.prepare(`INSERT OR IGNORE INTO courses
(id,title,credits,level,semester,skills,description,prerequisites,tracks)
VALUES (@id,@title,@credits,@level,@semester,@skills,@description,@prerequisites,@tracks)`);
const seed = db.transaction(() => seedCourses.forEach(course => insertCourse.run({
  ...course, skills: JSON.stringify(course.skills), prerequisites: JSON.stringify(course.prerequisites), tracks: JSON.stringify(course.tracks)
})));
seed();

function seedStaffFromEnv() {
  const staff = [
    { name: process.env.ADMIN_NAME, email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD, role: 'admin' },
    { name: process.env.FACULTY_NAME, email: process.env.FACULTY_EMAIL, password: process.env.FACULTY_PASSWORD, role: 'faculty' }
  ];
  const insert = db.prepare('INSERT OR IGNORE INTO users (name,email,password_hash,role) VALUES (?,?,?,?)');
  for (const person of staff) {
    if (person.name && person.email && person.password && person.password.length >= 12) {
      insert.run(person.name, person.email.toLowerCase(), bcrypt.hashSync(person.password, 12), person.role);
    }
  }
}
seedStaffFromEnv();
module.exports = db;
