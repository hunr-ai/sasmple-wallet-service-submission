exports.up = async function up(knex) {
  const hasTransactions = await knex.schema.hasTable('transactions');
  const hasDeposits = await knex.schema.hasTable('deposits');
  const hasTransfers = await knex.schema.hasTable('transfers');
  const hasWallets = await knex.schema.hasTable('wallets');

  if (hasWallets) {
    const hasAssetSymbol = await knex.schema.hasColumn('wallets', 'asset_symbol');
    const hasCurrency = await knex.schema.hasColumn('wallets', 'currency');

    if (!hasAssetSymbol) {
      await knex.schema.alterTable('wallets', (table) => {
        table.string('asset_symbol');
      });
    }

    await knex('wallets').update({ asset_symbol: 'USDC' }).whereNull('asset_symbol');

    if (hasCurrency) {
      await knex('wallets').update({ asset_symbol: 'USDC' }).where('currency', 'USD');
    }
  }

  if (!hasDeposits) {
    await knex.schema.createTable('deposits', (table) => {
      table.increments('id').primary();
      table.integer('wallet_id').unsigned().notNullable();
      table.string('tx_hash').notNullable().unique();
      table.integer('amount').notNullable();
      table.string('asset_symbol').notNullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

      table.foreign('wallet_id').references('wallets.id').onDelete('RESTRICT');
      table.check('amount > 0');
    });
  }

  if (!hasTransfers) {
    await knex.schema.createTable('transfers', (table) => {
      table.increments('id').primary();
      table.integer('sender_wallet_id').unsigned().notNullable();
      table.integer('recipient_wallet_id').unsigned().notNullable();
      table.integer('amount').notNullable();
      table.string('asset_symbol').notNullable();
      table.string('status').notNullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

      table.foreign('sender_wallet_id').references('wallets.id').onDelete('RESTRICT');
      table.foreign('recipient_wallet_id').references('wallets.id').onDelete('RESTRICT');
      table.check('amount > 0');
    });
  }

  if (hasTransactions) {
    const rows = await knex('transactions').select('*');
    const transferRows = rows.map((row) => ({
      id: row.id,
      sender_wallet_id: row.sender_wallet_id,
      recipient_wallet_id: row.receiver_wallet_id,
      amount: row.amount,
      asset_symbol: row.currency === 'USD' ? 'USDC' : row.currency,
      status: row.status,
      created_at: row.created_at
    }));

    if (transferRows.length > 0) {
      await knex('transfers').insert(transferRows).onConflict('id').ignore();
    }

    await knex.schema.dropTable('transactions');
  }
};

exports.down = async function down(knex) {
  const hasTransactions = await knex.schema.hasTable('transactions');
  const hasTransfers = await knex.schema.hasTable('transfers');

  if (!hasTransactions) {
    await knex.schema.createTable('transactions', (table) => {
      table.increments('id').primary();
      table.integer('sender_wallet_id').unsigned().notNullable();
      table.integer('receiver_wallet_id').unsigned().notNullable();
      table.integer('amount').notNullable();
      table.string('currency').notNullable();
      table.string('status').notNullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

      table.foreign('sender_wallet_id').references('wallets.id').onDelete('RESTRICT');
      table.foreign('receiver_wallet_id').references('wallets.id').onDelete('RESTRICT');
      table.check('amount > 0');
    });
  }

  if (hasTransfers) {
    const rows = await knex('transfers').select('*');
    const transactionRows = rows.map((row) => ({
      id: row.id,
      sender_wallet_id: row.sender_wallet_id,
      receiver_wallet_id: row.recipient_wallet_id,
      amount: row.amount,
      currency: row.asset_symbol,
      status: row.status,
      created_at: row.created_at
    }));

    if (transactionRows.length > 0) {
      await knex('transactions').insert(transactionRows).onConflict('id').ignore();
    }

    await knex.schema.dropTable('transfers');
  }

  await knex.schema.dropTableIfExists('deposits');
};
