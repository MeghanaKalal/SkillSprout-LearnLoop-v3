const crypto = require('crypto');
const logger = require('../utils/logger');

/** Attaches a request id and logs one structured line per finished request. */
function requestLogger(req, res, next) {
  const requestId = req.get('x-request-id') || crypto.randomUUID();
  const started = process.hrtime.bigint();
  req.id = requestId;
  req.log = logger.child({ requestId });
  res.setHeader('X-Request-Id', requestId);
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    req.log[level]('request completed', {
      method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode,
      durationMs: Math.round(durationMs * 10) / 10, userId: req.user?.id, ip: req.ip
    });
  });
  next();
}
module.exports = requestLogger;
