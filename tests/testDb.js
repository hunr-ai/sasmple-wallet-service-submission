const db = require('../src/db/knex');

async function resetDatabase() {
  await db.migrate.rollback(undefined, true);
  await db.migrate.latest();
}

async function closeDatabase() {
  await db.destroy();
}

module.exports = {
  db,
  resetDatabase,
  closeDatabase
};
