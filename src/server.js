const config = require('./config');
const db = require('./db/knex');
const app = require('./app');

let server;

async function start() {
  await db.migrate.latest();
  server = app.listen(config.port, () => {
    console.log(`Wallet service listening on port ${config.port}`);
  });
}

function shutdown() {
  if (!server) {
    db.destroy().finally(() => process.exit(0));
    return;
  }

  server.close(async () => {
    await db.destroy();
    process.exit(0);
  });
}

start().catch(async (error) => {
  console.error(error);
  await db.destroy();
  process.exit(1);
});

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
