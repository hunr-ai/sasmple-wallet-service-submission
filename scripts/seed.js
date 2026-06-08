require('dotenv').config();

const bcrypt = require('bcryptjs');
const db = require('../src/db/knex');
const config = require('../src/config');
const { createWalletForUser } = require('../src/services/wallets');

const demoUsers = [
  { email: 'alice@example.com', password: 'Password123!', name: 'Alice Demo' },
  { email: 'bob@example.com', password: 'Password123!', name: 'Bob Demo' }
];

async function seed() {
  await db.migrate.latest();

  for (const demoUser of demoUsers) {
    const existingUser = await db('users').where({ email: demoUser.email }).first();
    if (existingUser) {
      continue;
    }

    await db.transaction(async (trx) => {
      const passwordHash = await bcrypt.hash(demoUser.password, config.bcryptRounds);
      const [userId] = await trx('users').insert({
        email: demoUser.email,
        password_hash: passwordHash,
        name: demoUser.name
      });

      const wallet = await createWalletForUser(trx, userId);
      if (config.initialWalletBalance > 0) {
        await trx('deposits').insert({
          wallet_id: wallet.id,
          tx_hash: `seed-${demoUser.email}`,
          amount: config.initialWalletBalance,
          asset_symbol: config.assetSymbol
        });
      }
    });
  }
}

seed()
  .then(async () => {
    console.log('Seed complete. Demo password for all users: Password123!');
    await db.destroy();
  })
  .catch(async (error) => {
    console.error(error);
    await db.destroy();
    process.exit(1);
  });
