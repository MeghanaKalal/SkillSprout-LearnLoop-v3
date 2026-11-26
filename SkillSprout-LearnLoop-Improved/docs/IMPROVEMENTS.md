# LetzProject feedback → what changed (v3.0.0)

| Area for improvement / recommendation | Fix | Where |
|---|---|---|
| Lack of structured logging | Zero-dependency JSON logger (Winston-style API: `info/warn/error/debug`, `child()`), secret redaction, `LOG_LEVEL`. Every request gets an `X-Request-Id` and one log line (method, path, status, duration, user). Login, enroll, complete and unhandled errors are logged with context. | `backend/utils/logger.js`, `backend/middleware/requestLogger.js` |
| No pagination / infinite scroll | `GET /api/courses?page&limit&q&level&semester` does search and filters in SQL with `LIMIT/OFFSET` (max 50/page) and returns `pagination {page, limit, total, totalPages, hasMore}`. The library uses infinite scroll (IntersectionObserver) with a "Load more" fallback, debounced search and stale-response protection. | `backend/routes/courseRoutes.js`, `frontend/js/app.js` |
| Imperative frontend state | Small reactive store: immutable state, `store.subscribe(['keys'], render)`; a view re-renders only when its slices change. All handlers now just call `store.set(...)`. | `frontend/js/store.js`, `frontend/js/app.js` |
| Missing database migration strategy | Versioned, transactional runner with a `schema_migrations` table. Each `NNN_name.js` migration runs exactly once, rolls back on failure and is safe on existing databases. Runs on start or via `npm run migrate`. | `backend/database/migrate.js`, `backend/database/migrations/` |
| Swagger API documentation | OpenAPI 3 spec for every endpoint, Swagger UI at `/api/docs`, raw spec at `/api/docs/openapi.json`. | `backend/docs/openapi.js`, `backend/routes/docsRoutes.js` |
| "Simulation" mode for career goals | `GET /api/courses/roadmap/simulate?goal=` returns the roadmap for another goal plus added / dropped courses, credits, semesters and completed credits carried over. Nothing is saved. UI panel on "My roadmap" with a "Switch to this goal" button. | `backend/services/roadmap.js`, roadmap view |

## Bug found and fixed along the way
Goal selection used to include track courses without their prerequisites. For **Data Science**, `AI401` needs `AI301` (an AI-track course), so strict roadmap generation threw an error. `selectForGoal` now includes transitive prerequisites.

## Also changed
- `GET /api/progress` now includes `title, credits, level, semester` per enrollment, so the UI no longer needs the whole catalog loaded.
- New tests: `tests/features.test.js` (pagination, simulation, docs, request ids, migrations) and `tests/unit.test.js` (logger, store, simulation, goal selection).
