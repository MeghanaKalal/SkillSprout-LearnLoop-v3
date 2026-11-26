/**
 * Structured JSON logger (Winston/Bunyan-style API, zero dependencies).
 * Every entry is one JSON line: { time, level, msg, ...context }.
 * Control verbosity with LOG_LEVEL (error|warn|info|debug). Silent when NODE_ENV=test
 * unless LOG_LEVEL is set explicitly.
 */
const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const SENSITIVE = /^(password|password_hash|token|authorization|secret|jwt)$/i;

function resolveLevel() {
  const configured = (process.env.LOG_LEVEL || '').toLowerCase();
  if (configured === 'silent') return -1;
  if (configured in LEVELS) return LEVELS[configured];
  return process.env.NODE_ENV === 'test' ? -1 : LEVELS.info;
}

function redact(value, depth = 0) {
  if (depth > 4 || value === null || typeof value !== 'object') return value;
  if (value instanceof Error) return { name: value.name, message: value.message, stack: value.stack };
  if (Array.isArray(value)) return value.map(item => redact(item, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, SENSITIVE.test(key) ? '[REDACTED]' : redact(item, depth + 1)]));
}

function createLogger(baseContext = {}, sink = line => process.stdout.write(line + '\n')) {
  const write = (level, msg, context) => {
    if (LEVELS[level] > resolveLevel()) return;
    const entry = { time: new Date().toISOString(), level, msg, ...baseContext, ...(redact(context) || {}) };
    sink(JSON.stringify(entry));
  };
  const logger = { child: extra => createLogger({ ...baseContext, ...extra }, sink) };
  for (const level of Object.keys(LEVELS)) logger[level] = (msg, context) => write(level, msg, context);
  return logger;
}

module.exports = createLogger({ service: 'skillsprout' });
module.exports.createLogger = createLogger;
module.exports.redact = redact;
