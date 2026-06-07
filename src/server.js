const config = require('./config');
const db = require('./db/knex');
const app = require('./app');

const server = app.listen(config.port, () => {
  console.log(`Wallet service listening on port ${config.port}`);
});

function shutdown() {
  server.close(async () => {
    await db.destroy();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
