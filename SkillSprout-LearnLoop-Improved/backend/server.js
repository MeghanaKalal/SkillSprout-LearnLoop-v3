require('dotenv').config();
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  require('./utils/logger').error('Please set JWT_SECRET in your .env file to a random value of at least 32 characters.');
  process.exit(1);
}
const app = require('./app');
const port = Number(process.env.PORT) || 3000;
const logger = require('./utils/logger');
const server = app.listen(port, () => logger.info('server started', { port, docs: `http://localhost:${port}/api/docs` }));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { logger.info('shutting down', { signal }); server.close(() => process.exit(0)); });
process.on('unhandledRejection', reason => logger.error('unhandled rejection', { error: reason }));
