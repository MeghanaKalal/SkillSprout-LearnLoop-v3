/** OpenAPI 3 description of the SkillSprout API. Served at /api/docs (Swagger UI) and /api/docs/openapi.json. */
const bearer = [{ bearerAuth: [] }];
const err = { description: 'Error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } };
const ok = (description, schema) => ({ description, content: { 'application/json': { schema } } });
const goalEnum = ['Full-Stack Web Development', 'Artificial Intelligence', 'Data Science', 'Not sure yet'];

module.exports = {
  openapi: '3.0.3',
  info: { title: 'SkillSprout LearnLoop API', version: '3.0.0', description: 'Learning-roadmap API with strict prerequisite validation, progress tracking, role-based access and goal simulation.' },
  servers: [{ url: '/api' }],
  tags: [{ name: 'Auth' }, { name: 'Courses' }, { name: 'Progress' }, { name: 'System' }],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Error: { type: 'object', properties: { error: { type: 'string' } } },
      User: { type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' }, email: { type: 'string' }, role: { type: 'string', enum: ['student', 'faculty', 'admin'] }, branch: { type: 'string' }, semester: { type: 'integer' }, experience: { type: 'string' }, goal: { type: 'string', enum: goalEnum } } },
      AuthResult: { type: 'object', properties: { token: { type: 'string' }, user: { $ref: '#/components/schemas/User' } } },
      Course: { type: 'object', properties: { id: { type: 'string', example: 'WD201' }, title: { type: 'string' }, credits: { type: 'integer' }, level: { type: 'string', enum: ['Beginner', 'Intermediate', 'Advanced'] }, semester: { type: 'integer' }, skills: { type: 'array', items: { type: 'string' } }, description: { type: 'string' }, prerequisites: { type: 'array', items: { type: 'string' } }, tracks: { type: 'array', items: { type: 'string' } } } },
      Pagination: { type: 'object', properties: { page: { type: 'integer' }, limit: { type: 'integer' }, total: { type: 'integer' }, totalPages: { type: 'integer' }, hasMore: { type: 'boolean' } } },
      Enrollment: { type: 'object', properties: { courseId: { type: 'string' }, enrolledAt: { type: 'string' }, completedAt: { type: 'string', nullable: true } } },
      Simulation: { type: 'object', properties: { currentGoal: { type: 'string' }, simulatedGoal: { type: 'string' }, courses: { type: 'array', items: { $ref: '#/components/schemas/Course' } }, added: { type: 'array', items: { type: 'object' } }, removed: { type: 'array', items: { type: 'object' } }, kept: { type: 'integer' }, current: { type: 'object' }, simulated: { type: 'object' } } }
    }
  },
  paths: {
    '/health': { get: { tags: ['System'], summary: 'Health check', responses: { 200: ok('Service is up', { type: 'object', properties: { status: { type: 'string' } } }) } } },
    '/auth/register': { post: { tags: ['Auth'], summary: 'Create a student account', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['name', 'email', 'password'], properties: { name: { type: 'string' }, email: { type: 'string' }, password: { type: 'string', minLength: 8, maxLength: 72 } } } } } }, responses: { 201: ok('Account created', { $ref: '#/components/schemas/AuthResult' }), 400: err, 409: err, 429: err } } },
    '/auth/login': { post: { tags: ['Auth'], summary: 'Sign in', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string' }, password: { type: 'string' } } } } } }, responses: { 200: ok('Signed in', { $ref: '#/components/schemas/AuthResult' }), 401: err, 429: err } } },
    '/auth/me': { get: { tags: ['Auth'], summary: 'Current user', security: bearer, responses: { 200: ok('Current user', { type: 'object', properties: { user: { $ref: '#/components/schemas/User' } } }), 401: err } } },
    '/auth/profile': { patch: { tags: ['Auth'], summary: 'Update learning profile', security: bearer, requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { name: { type: 'string' }, branch: { type: 'string' }, semester: { type: 'integer' }, experience: { type: 'string' }, goal: { type: 'string', enum: goalEnum } } } } } }, responses: { 200: ok('Updated user', { type: 'object', properties: { user: { $ref: '#/components/schemas/User' } } }), 400: err, 401: err } } },
    '/courses': {
      get: { tags: ['Courses'], summary: 'Paginated course catalog', security: bearer, parameters: [
        { name: 'page', in: 'query', schema: { type: 'integer', default: 1, minimum: 1 } },
        { name: 'limit', in: 'query', schema: { type: 'integer', default: 12, minimum: 1, maximum: 50 } },
        { name: 'q', in: 'query', description: 'Search id, title, description or skills', schema: { type: 'string' } },
        { name: 'level', in: 'query', schema: { type: 'string', enum: ['all', 'Beginner', 'Intermediate', 'Advanced'] } },
        { name: 'semester', in: 'query', schema: { type: 'string', example: '2' } }],
        responses: { 200: ok('A page of courses', { type: 'object', properties: { courses: { type: 'array', items: { $ref: '#/components/schemas/Course' } }, pagination: { $ref: '#/components/schemas/Pagination' } } }), 400: err, 401: err } },
      post: { tags: ['Courses'], summary: 'Create a course (faculty/admin)', security: bearer, requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Course' } } } }, responses: { 201: ok('Created', { type: 'object', properties: { course: { $ref: '#/components/schemas/Course' } } }), 400: err, 403: err, 409: err } }
    },
    '/courses/roadmap': { get: { tags: ['Courses'], summary: 'Roadmap for the current goal (Kahn topological order)', security: bearer, responses: { 200: ok('Ordered courses', { type: 'object', properties: { courses: { type: 'array', items: { $ref: '#/components/schemas/Course' } } } }), 401: err } } },
    '/courses/roadmap/simulate': { get: { tags: ['Courses'], summary: 'Simulation mode: preview another career goal', description: 'Computes the roadmap the student would get under another goal and compares it with their current one. Nothing is saved.', security: bearer, parameters: [{ name: 'goal', in: 'query', required: true, schema: { type: 'string', enum: goalEnum } }], responses: { 200: ok('Simulation result', { type: 'object', properties: { simulation: { $ref: '#/components/schemas/Simulation' } } }), 400: err, 401: err } } },
    '/courses/{id}': { delete: { tags: ['Courses'], summary: 'Delete a course (admin)', security: bearer, parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Removed' }, 403: err, 404: err } } },
    '/progress': { get: { tags: ['Progress'], summary: 'My enrollments', security: bearer, responses: { 200: ok('Enrollments', { type: 'object', properties: { enrollments: { type: 'array', items: { $ref: '#/components/schemas/Enrollment' } } } }), 401: err } } },
    '/progress/{courseId}/enroll': { post: { tags: ['Progress'], summary: 'Enroll (all prerequisites must be completed)', security: bearer, parameters: [{ name: 'courseId', in: 'path', required: true, schema: { type: 'string' } }], responses: { 201: { description: 'Enrolled' }, 404: err, 409: err } } },
    '/progress/{courseId}/complete': { post: { tags: ['Progress'], summary: 'Mark a course complete', security: bearer, parameters: [{ name: 'courseId', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Completed' }, 404: err, 409: err } } }
  }
};
