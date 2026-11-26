/* SkillSprout LearnLoop — the browser handles the interface; the server owns the data. */
const API = '/api';
const TOKEN_KEY = 'skillsprout_session';
const GOALS = ['Full-Stack Web Development', 'Artificial Intelligence', 'Data Science'];
const SIM_GOALS = [...GOALS, 'Not sure yet'];
const PAGE_SIZE = 12;
const PAGE_NAMES = { dashboard: 'Overview', roadmap: 'My roadmap', catalog: 'Course library', progress: 'My progress' };
let token = sessionStorage.getItem(TOKEN_KEY) || '';
let authMode = 'login';
let toastTimer;
let catalogRequest = 0;
let searchTimer;
let scrollObserver;
const $ = id => document.getElementById(id);
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[char]);

/* ---- Reactive state: views subscribe to the slices they depend on (see store.js) ---- */
const emptyCatalog = { items: [], page: 0, total: 0, hasMore: false, loading: false, error: '' };
const store = createStore({
  user: null, enrollments: [], roadmap: [], simulation: null, simulating: false,
  catalog: emptyCatalog, filters: { q: '', level: 'all', semester: 'all' }
});
const state = () => store.get();

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && token) signOut(false);
    throw new Error(payload.error || 'Something went wrong. Please try again.');
  }
  return payload;
}
function toast(message) {
  const el = $('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}
function showAuth(message = '') {
  $('authScreen').hidden = false;
  $('appShell').hidden = true;
  $('authError').textContent = message;
}
function setAuthMode(mode) {
  authMode = mode;
  const registering = mode === 'register';
  $('authHeading').textContent = registering ? 'Start your learning garden.' : 'Welcome back.';
  $('authCopy').textContent = registering ? 'Create an account and build a learning path that feels like yours.' : 'Sign in to continue growing your skills.';
  $('nameField').hidden = !registering;
  $('authName').required = registering;
  $('authPassword').autocomplete = registering ? 'new-password' : 'current-password';
  $('authSubmit').textContent = registering ? 'Create my account →' : 'Sign in →';
  $('authSwitchText').innerHTML = registering ? 'Already have an account? <button type="button" id="authSwitch">Sign in</button>' : 'New to SkillSprout? <button type="button" id="authSwitch">Create an account</button>';
  $('authSwitch').addEventListener('click', () => setAuthMode(registering ? 'login' : 'register'));
  $('authError').textContent = '';
}
async function submitAuth(event) {
  event.preventDefault();
  const button = $('authSubmit');
  button.disabled = true;
  $('authError').textContent = '';
  const body = { email: $('authEmail').value.trim(), password: $('authPassword').value };
  if (authMode === 'register') body.name = $('authName').value.trim();
  try {
    const result = await api(`/auth/${authMode}`, { method: 'POST', body: JSON.stringify(body) });
    token = result.token;
    sessionStorage.setItem(TOKEN_KEY, token);
    store.set({ user: result.user });
    await enterApp();
    if (authMode === 'register') openProfile();
  } catch (error) { $('authError').textContent = error.message; }
  finally { button.disabled = false; }
}
function signOut(showMessage = true) {
  token = '';
  catalogRequest++;
  store.set({ user: null, enrollments: [], roadmap: [], simulation: null, simulating: false, catalog: emptyCatalog, filters: { q: '', level: 'all', semester: 'all' } });
  sessionStorage.removeItem(TOKEN_KEY);
  showAuth(showMessage ? 'You have signed out safely.' : 'Your session ended. Please sign in again.');
}
async function enterApp() {
  const [me, roadmap, progress] = await Promise.all([api('/auth/me'), api('/courses/roadmap'), api('/progress')]);
  const user = me.user;
  store.set({ user, roadmap: roadmap.courses, enrollments: progress.enrollments, simulation: null });
  $('authScreen').hidden = true;
  $('appShell').hidden = false;
  $('roleChip').textContent = user.role.charAt(0).toUpperCase() + user.role.slice(1);
  $('courseManager').hidden = !['faculty','admin'].includes(user.role);
  $('todayLabel').textContent = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date());
  loadCatalog({ reset: true });
  if (!user.name || user.name === 'Student') openProfile();
}

/* ---- Selectors (derived from state) ---- */
function enrollment(courseId) { return state().enrollments.find(item => item.courseId === courseId); }
function isCompleted(id) { return Boolean(enrollment(id)?.completedAt); }
function isEnrolled(id) { return Boolean(enrollment(id)); }
function isUnlocked(course) { return course.prerequisites.every(isCompleted); }
function status(course) { return isCompleted(course.id) ? 'Completed' : isEnrolled(course.id) ? 'In progress' : isUnlocked(course) ? 'Ready to start' : 'Locked'; }
function statusClass(value) { return value === 'Completed' ? 'done' : value === 'Locked' ? 'locked' : ''; }
function completedCourses() { return state().enrollments.filter(item => item.completedAt); }
function enrolledCourses() { return state().enrollments; }
function earnedCredits() { return completedCourses().reduce((sum, course) => sum + course.credits, 0); }
function totalCredits() { return enrolledCourses().reduce((sum, course) => sum + course.credits, 0); }
function progressPercent() { const selected = enrolledCourses(); return selected.length ? Math.round(completedCourses().length / selected.length * 100) : 0; }
function renderIdentity() {
  const { user } = state();
  if (!user) return;
  const name = user.name || 'Student';
  const initial = name.charAt(0).toUpperCase();
  $('sideName').textContent = name;
  $('sideBranch').textContent = `${user.branch || 'Your learning space'} · ${user.role || 'student'}`;
  $('sideAvatar').textContent = initial; $('topAvatar').textContent = initial;
  $('welcomeTitle').textContent = `Good to see you, ${name.split(' ')[0]}.`;
  $('profileSummary').textContent = `${user.branch} · Semester ${user.semester} · ${user.experience}. Your path is shaped around ${user.goal.toLowerCase()}.`;
  $('goalPill').textContent = `🌿 ${user.goal}`; $('roadmapGoal').textContent = user.goal;
}
function renderStats() {
  $('completedCount').textContent = completedCourses().length;
  $('activeCount').textContent = enrolledCourses().filter(course => !course.completedAt).length;
  $('creditsCount').textContent = earnedCredits(); $('overallPercent').textContent = `${progressPercent()}%`;
}
function renderDashboard() {
  const { roadmap } = state();
  $('dashboardRoadmap').innerHTML = roadmap.slice(0, 5).map((course, index) => {
    const value = status(course);
    return `<div class="mini-step"><div class="step-dot">${isCompleted(course.id) ? '✓' : index + 1}</div><div><strong>${escapeHTML(course.title)}</strong><small>${escapeHTML(course.id)} · ${course.credits} credits</small></div><span class="status ${statusClass(value)}">${value}</span></div>`;
  }).join('');
}
function renderRoadmap() {
  const { user, roadmap: list } = state();
  if (!user) return;
  const done = list.filter(course => isCompleted(course.id)).length;
  $('roadmapPercent').textContent = `${list.length ? Math.round(done / list.length * 100) : 0}%`;
  $('roadmapMeta').textContent = `A suggested path for ${user.branch} · courses unlock as prerequisites are completed`;
  $('fullRoadmap').innerHTML = [1,2,3,4,5,6,7,8].map(term => {
    const group = list.filter(course => course.semester === term);
    if (!group.length) return '';
    return `<article class="semester-card"><div class="semester-head"><h3>Semester ${term}</h3><span>${group.length} suggested courses</span></div>${group.map(course => `<div class="road-course"><div class="course-check">${isCompleted(course.id) ? '✓' : '•'}</div><div class="road-course-info"><strong>${escapeHTML(course.title)}</strong><small>${escapeHTML(course.id)} · ${course.credits} credits · ${escapeHTML(course.level)}</small></div><span class="status ${statusClass(status(course))}">${status(course)}</span></div>`).join('')}</article>`;
  }).join('');
}

/* ---- Course library: server-side pagination + infinite scroll ---- */
async function loadCatalog({ reset = false } = {}) {
  const { catalog, filters } = state();
  if (!reset && (catalog.loading || !catalog.hasMore)) return;
  const requestId = ++catalogRequest;
  const page = reset ? 1 : catalog.page + 1;
  store.set({ catalog: { ...(reset ? emptyCatalog : catalog), loading: true, error: '' } });
  const params = new URLSearchParams({ page, limit: PAGE_SIZE });
  if (filters.q) params.set('q', filters.q);
  if (filters.level !== 'all') params.set('level', filters.level);
  if (filters.semester !== 'all') params.set('semester', filters.semester);
  try {
    const result = await api(`/courses?${params}`);
    if (requestId !== catalogRequest) return; // a newer search superseded this response
    const previous = reset ? [] : state().catalog.items;
    store.set({ catalog: { items: [...previous, ...result.courses], page: result.pagination.page, total: result.pagination.total, hasMore: result.pagination.hasMore, loading: false, error: '' } });
  } catch (error) {
    if (requestId !== catalogRequest) return;
    store.set({ catalog: { ...state().catalog, loading: false, error: error.message } });
  }
}
function renderCatalog() {
  const { catalog } = state();
  const { items, total, loading, hasMore, error } = catalog;
  $('courseResultCount').textContent = loading && !items.length ? 'Loading courses…' : `Showing ${items.length} of ${total} courses`;
  $('courseGrid').innerHTML = items.length ? items.map(course => {
    const enrolled = isEnrolled(course.id), done = isCompleted(course.id), unlocked = isUnlocked(course);
    const label = done ? 'Completed' : enrolled ? 'Enrolled' : unlocked ? 'Enroll' : 'Locked';
    const tags = course.skills.slice(0, 3).map(skill => `<span>${escapeHTML(skill)}</span>`).join('');
    return `<article class="catalog-card"><div class="course-card-top"><span class="course-code">${escapeHTML(course.id)}</span><span class="difficulty">${escapeHTML(course.level)}</span></div><h3>${escapeHTML(course.title)}</h3><p>${escapeHTML(course.description)}</p><div class="course-tags">${tags}</div><div class="card-bottom"><small>Semester ${course.semester} · ${course.credits} credits</small><button class="enroll-button" data-enroll="${escapeHTML(course.id)}" ${done || enrolled || !unlocked ? 'disabled' : ''}>${label}</button></div></article>`;
  }).join('') : (loading ? '' : '<div class="empty-state" style="grid-column:1/-1"><span>🍃</span>No courses match that search. Try another keyword or filter.</div>');
  const footer = $('catalogFooter');
  footer.hidden = !(loading || hasMore || error);
  footer.querySelector('#catalogStatus').textContent = error || (loading ? 'Loading more courses…' : '');
  $('loadMore').hidden = loading || !(hasMore || error);
  $('loadMore').textContent = error ? 'Try again' : 'Load more courses';
}
function renderProgress() {
  const selected = enrolledCourses(), finished = completedCourses(), active = selected.filter(course => !course.completedAt);
  const percent = progressPercent(), credits = earnedCredits(), total = totalCredits();
  $('ringPercent').textContent = `${percent}%`;
  $('progressRing').style.background = `conic-gradient(#6e9369 ${percent * 3.6}deg, #e9eee5 0deg)`;
  $('earnedCredits').textContent = credits; $('totalCredits').textContent = total;
  $('creditBar').style.width = `${total ? credits / total * 100 : 0}%`;
  $('progressCompleted').textContent = finished.length; $('progressActive').textContent = active.length;
  $('progressHeadline').textContent = percent === 100 && selected.length ? 'Look at you — path completed!' : percent > 0 ? "You're finding your rhythm." : 'Your story is just beginning.';
  $('progressMessage').textContent = selected.length ? `You've completed ${finished.length} of ${selected.length} enrolled courses. Keep taking it one step at a time.` : 'Enroll in a course and take your first step. We will keep track as you go.';
  $('progressCourseList').innerHTML = selected.length ? selected.map(course => `<div class="progress-course-row"><div class="step-dot">${course.completedAt ? '✓' : '↗'}</div><div><strong>${escapeHTML(course.title)}</strong><small>${escapeHTML(course.courseId)} · ${course.credits} credits</small></div>${course.completedAt ? '<span class="status done">Completed</span>' : `<button class="enroll-button" data-complete="${escapeHTML(course.courseId)}">Mark complete</button>`}</div>`).join('') : '<div class="empty-state"><span>🌱</span>You have not enrolled in a course yet.<br>Visit the course library to choose your first one.</div>';
}

/* ---- Simulation mode: preview how a different career goal changes the roadmap ---- */
const diffList = (title, list, tone) => `<div class="sim-col ${tone}"><h4>${title} <b>${list.length}</b></h4>${list.length ? `<ul>${list.map(course => `<li><strong>${escapeHTML(course.id)}</strong> ${escapeHTML(course.title)} <small>Sem ${course.semester} · ${course.credits} cr</small></li>`).join('')}</ul>` : '<p class="sim-none">No changes</p>'}</div>`;
function renderSimulation() {
  const { user, simulation, simulating } = state();
  const panel = $('simulationResult');
  $('simRun').disabled = simulating;
  $('simRun').textContent = simulating ? 'Simulating…' : 'Simulate';
  if (!user || !simulation) { panel.innerHTML = ''; panel.hidden = true; return; }
  const { current, simulated, added, removed, kept, simulatedGoal, currentGoal } = simulation;
  const same = simulatedGoal === currentGoal;
  const stat = (label, a, b) => `<div class="sim-stat"><span>${label}</span><strong>${a}<i>→</i>${b}</strong></div>`;
  panel.hidden = false;
  panel.innerHTML = `<div class="sim-head"><div><span class="eyebrow">SIMULATION · NOTHING IS SAVED</span><h3>${escapeHTML(simulatedGoal)}</h3></div><div class="sim-actions">${same ? '' : '<button class="primary-button" id="simApply" type="button">Switch to this goal</button>'}<button class="outline-button" id="simClear" type="button">Exit simulation</button></div></div>
    <div class="sim-stats">${stat('Courses', current.totalCourses, simulated.totalCourses)}${stat('Credits', current.totalCredits, simulated.totalCredits)}${stat('Semesters', current.semesters, simulated.semesters)}${stat('Completed credits carried over', current.completedCredits, simulated.completedCredits)}</div>
    ${same ? '<p class="sim-note">This is already your current goal.</p>' : `<p class="sim-note">${kept} course${kept === 1 ? '' : 's'} stay on your path.</p><div class="sim-diff">${diffList('New courses', added, 'add')}${diffList('Dropped courses', removed, 'drop')}</div>`}`;
}
async function runSimulation() {
  const goal = $('simGoal').value;
  store.set({ simulating: true });
  try { const result = await api(`/courses/roadmap/simulate?goal=${encodeURIComponent(goal)}`); store.set({ simulation: result.simulation, simulating: false }); }
  catch (error) { store.set({ simulating: false }); toast(error.message); }
}
async function applySimulatedGoal() {
  const { user, simulation } = state();
  if (!simulation) return;
  await saveProfile({ ...user, goal: simulation.simulatedGoal });
}

function setView(view) {
  document.querySelectorAll('.view').forEach(section => section.classList.toggle('active', section.id === `view-${view}`));
  document.querySelectorAll('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.view === view));
  $('pageName').textContent = PAGE_NAMES[view] || 'Overview'; $('sidebar').classList.remove('open'); window.scrollTo({ top: 0, behavior: 'smooth' });
}
async function refreshProgress() { const result = await api('/progress'); store.set({ enrollments: result.enrollments }); }
async function enrollCourse(id) {
  try { await api(`/progress/${encodeURIComponent(id)}/enroll`, { method: 'POST', body: '{}' }); await refreshProgress(); toast('Course added to your learning list. 🌱'); }
  catch (error) { toast(error.message); }
}
async function completeCourse(id) {
  try { await api(`/progress/${encodeURIComponent(id)}/complete`, { method: 'POST', body: '{}' }); await refreshProgress(); toast('Nice work! Course marked as complete. 🌿'); }
  catch (error) { toast(error.message); }
}
function openProfile() {
  const { user } = state();
  $('studentName').value = user?.name || ''; $('branch').value = user?.branch || 'CSE';
  $('semester').value = String(user?.semester || 1); $('experience').value = user?.experience || 'New to coding';
  $('goal').value = user?.goal === 'Not sure yet' ? 'Not sure yet' : user?.goal || GOALS[0];
  $('onboardingModal').classList.add('open');
}
function closeProfile() { $('onboardingModal').classList.remove('open'); }
/** Accepts either a <form> or a plain profile object. */
async function saveProfile(source) {
  let body;
  if (source instanceof HTMLFormElement) {
    const data = new FormData(source);
    body = Object.fromEntries(['name', 'branch', 'semester', 'experience', 'goal'].map(key => [key, data.get(key)]));
  } else body = Object.fromEntries(['name', 'branch', 'semester', 'experience', 'goal'].map(key => [key, source[key]]));
  body.semester = Number(body.semester);
  try {
    const result = await api('/auth/profile', { method: 'PATCH', body: JSON.stringify(body) });
    const roadmap = await api('/courses/roadmap');
    store.set({ user: result.user, roadmap: roadmap.courses, simulation: null });
    closeProfile(); toast('Your learning path has been updated. 🌱');
  } catch (error) { toast(error.message); }
}
async function createCourse(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const body = {
    id: String(data.get('id')).trim().toUpperCase(), title: String(data.get('title')).trim(),
    credits: Number(data.get('credits')), level: data.get('level'), semester: Number(data.get('semester')),
    skills: String(data.get('skills')).split(',').map(value => value.trim()).filter(Boolean),
    description: String(data.get('description')).trim(),
    prerequisites: String(data.get('prerequisites')).split(',').map(value => value.trim().toUpperCase()).filter(Boolean),
    tracks: data.getAll('tracks')
  };
  try {
    await api('/courses', { method: 'POST', body: JSON.stringify(body) });
    form.reset(); $('managerMessage').textContent = 'Course saved. It is now part of the course library.';
    const roadmap = await api('/courses/roadmap');
    store.set({ roadmap: roadmap.courses });
    loadCatalog({ reset: true });
  } catch (error) { $('managerMessage').textContent = error.message; }
}
function updateFilters(patch, delay = 0) {
  store.set({ filters: { ...state().filters, ...patch } });
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadCatalog({ reset: true }), delay);
}
function setupInfiniteScroll() {
  if (!('IntersectionObserver' in window)) return; // the "Load more" button remains as a fallback
  scrollObserver = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) loadCatalog(); }, { rootMargin: '300px' });
  scrollObserver.observe($('catalogSentinel'));
}

/* ---- Wire reactive subscriptions: each view re-renders only when its slices change ---- */
function bindViews() {
  store.subscribe(['user'], renderIdentity);
  store.subscribe(['enrollments'], () => { renderStats(); renderProgress(); });
  store.subscribe(['user', 'roadmap', 'enrollments'], () => { renderDashboard(); renderRoadmap(); });
  store.subscribe(['catalog', 'enrollments'], renderCatalog);
  store.subscribe(['user', 'simulation', 'simulating'], renderSimulation);
}
function wireEvents() {
  $('authForm').addEventListener('submit', submitAuth);
  $('authSwitch').addEventListener('click', () => setAuthMode('register'));
  $('logoutButton').addEventListener('click', () => signOut(true));
  document.querySelectorAll('.nav-item').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
  document.querySelectorAll('[data-go]').forEach(button => button.addEventListener('click', () => setView(button.dataset.go)));
  $('courseSearch').addEventListener('input', event => updateFilters({ q: event.target.value.trim() }, 300));
  $('difficultyFilter').addEventListener('change', event => updateFilters({ level: event.target.value }));
  $('semesterFilter').addEventListener('change', event => updateFilters({ semester: event.target.value }));
  $('loadMore').addEventListener('click', () => state().catalog.error ? loadCatalog({ reset: state().catalog.items.length === 0 }) : loadCatalog());
  $('courseGrid').addEventListener('click', event => { const button = event.target.closest('[data-enroll]'); if (button) enrollCourse(button.dataset.enroll); });
  $('progressCourseList').addEventListener('click', event => { const button = event.target.closest('[data-complete]'); if (button) completeCourse(button.dataset.complete); });
  $('simRun').addEventListener('click', runSimulation);
  $('simulationResult').addEventListener('click', event => {
    if (event.target.closest('#simApply')) applySimulatedGoal();
    if (event.target.closest('#simClear')) store.set({ simulation: null });
  });
  $('profileForm').addEventListener('submit', event => { event.preventDefault(); saveProfile(event.target); });
  $('closeModal').addEventListener('click', closeProfile); $('skipOnboarding').addEventListener('click', closeProfile);
  $('updateProfile').addEventListener('click', openProfile); $('editProfile').addEventListener('click', openProfile);
  $('onboardingModal').addEventListener('click', event => { if (event.target.id === 'onboardingModal') closeProfile(); });
  $('mobileMenu').addEventListener('click', () => $('sidebar').classList.toggle('open'));
  $('courseManagerForm').addEventListener('submit', createCourse);
}
async function boot() {
  bindViews(); wireEvents(); setupInfiniteScroll(); setAuthMode('login');
  if (!token) return showAuth();
  try { await enterApp(); } catch { signOut(false); }
}
document.addEventListener('DOMContentLoaded', boot);
