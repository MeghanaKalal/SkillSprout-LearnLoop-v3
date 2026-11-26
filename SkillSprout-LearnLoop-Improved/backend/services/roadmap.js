/** Kahn's topological sort. Prerequisite edges point from prerequisite to course. */
function topologicalSort(courses, options = {}) {
  if (!Array.isArray(courses)) throw new TypeError('Courses must be an array.');
  const byId = new Map();
  for (const course of courses) {
    if (!course || typeof course.id !== 'string' || !course.id.trim()) throw new Error('Every course needs a valid id.');
    if (byId.has(course.id)) throw new Error(`Duplicate course id: ${course.id}`);
    byId.set(course.id, course);
  }
  const indegree = new Map([...byId.keys()].map(id => [id, 0]));
  const dependents = new Map([...byId.keys()].map(id => [id, []]));
  for (const course of courses) {
    const prereqs = Array.isArray(course.prerequisites) ? course.prerequisites : [];
    for (const prereqId of new Set(prereqs)) {
      if (prereqId === course.id) throw new Error(`Course ${course.id} cannot require itself.`);
      if (!byId.has(prereqId)) {
        if (options.strictPrerequisites) throw new Error(`Course ${course.id} requires unknown prerequisite ${prereqId}.`);
        continue;
      }
      indegree.set(course.id, indegree.get(course.id) + 1);
      dependents.get(prereqId).push(course.id);
    }
  }
  const ready = courses.filter(course => indegree.get(course.id) === 0).map(course => course.id);
  const ordered = [];
  let head = 0;
  while (head < ready.length) {
    const id = ready[head++];
    ordered.push(byId.get(id));
    for (const childId of dependents.get(id)) {
      indegree.set(childId, indegree.get(childId) - 1);
      if (indegree.get(childId) === 0) ready.push(childId);
    }
  }
  if (ordered.length !== courses.length) throw new Error('A circular prerequisite was found in the course data.');
  return ordered;
}

const GOALS = ['Full-Stack Web Development', 'Artificial Intelligence', 'Data Science', 'Not sure yet'];

/**
 * Courses relevant to a career goal: the goal's track plus all semester-1 foundations,
 * plus every (transitive) prerequisite of those, so a track course never points at a missing one.
 */
function selectForGoal(courses, goal) {
  const byId = new Map(courses.map(course => [course.id, course]));
  const chosen = new Map();
  const visit = course => {
    if (!course || chosen.has(course.id)) return;
    chosen.set(course.id, course);
    (course.prerequisites || []).forEach(id => visit(byId.get(id)));
  };
  courses.filter(course => course.tracks.includes(goal) || course.semester === 1).forEach(visit);
  return courses.filter(course => chosen.has(course.id));
}

const summarize = (list, completed) => ({
  totalCourses: list.length,
  totalCredits: list.reduce((sum, course) => sum + course.credits, 0),
  semesters: new Set(list.map(course => course.semester)).size,
  completedCourses: list.filter(course => completed.has(course.id)).length,
  completedCredits: list.filter(course => completed.has(course.id)).reduce((sum, course) => sum + course.credits, 0)
});

/**
 * Simulation mode: build the roadmap a student WOULD get under another goal and compare it
 * with their current one, without saving anything. Completed work carries over where courses overlap.
 */
function simulateGoalChange(allCourses, currentGoal, simulatedGoal, completedIds = []) {
  if (!GOALS.includes(simulatedGoal)) throw new RangeError(`Unknown goal: ${simulatedGoal}`);
  const completed = new Set(completedIds);
  const current = topologicalSort(selectForGoal(allCourses, currentGoal), { strictPrerequisites: true });
  const simulated = topologicalSort(selectForGoal(allCourses, simulatedGoal), { strictPrerequisites: true });
  const currentIds = new Set(current.map(course => course.id));
  const simulatedIds = new Set(simulated.map(course => course.id));
  const pick = course => ({ id: course.id, title: course.title, credits: course.credits, semester: course.semester });
  return {
    currentGoal, simulatedGoal,
    courses: simulated,
    added: simulated.filter(course => !currentIds.has(course.id)).map(pick),
    removed: current.filter(course => !simulatedIds.has(course.id)).map(pick),
    kept: simulated.filter(course => currentIds.has(course.id)).length,
    current: summarize(current, completed),
    simulated: summarize(simulated, completed)
  };
}

module.exports = { topologicalSort, selectForGoal, simulateGoalChange, GOALS };
