require('dotenv').config();

const fs = require('fs');
const path = require('path');

const databaseUrl = process.env.DATABASE_URL || './data/wallet.sqlite3';
const testDatabaseUrl = process.env.TEST_DATABASE_URL || ':memory:';

function ensureSqliteDirectory(filename) {
  if (!filename || filename === ':memory:') {
    return;
  }

  const directory = path.dirname(path.resolve(filename));
  fs.mkdirSync(directory, { recursive: true });
}

ensureSqliteDirectory(databaseUrl);
ensureSqliteDirectory(testDatabaseUrl);

const baseConfig = {
  client: 'sqlite3',
  useNullAsDefault: true,
  migrations: {
    directory: path.join(__dirname, 'migrations')
  },
  pool: {
    afterCreate(connection, done) {
      connection.run('PRAGMA foreign_keys = ON', done);
    }
  }
};

module.exports = {
  development: {
    ...baseConfig,
    connection: {
      filename: databaseUrl
    }
  },
  test: {
    ...baseConfig,
    connection: {
      filename: testDatabaseUrl
    }
  },
  production: {
    ...baseConfig,
    connection: {
      filename: databaseUrl
    }
  }
};
