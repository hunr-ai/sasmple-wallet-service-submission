exports.up = async function up(knex) {
  await knex.schema.createTable('users', (table) => {
    table.increments('id').primary();
    table.string('email').notNullable().unique();
    table.string('password_hash').notNullable();
    table.string('name');
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('wallets', (table) => {
    table.increments('id').primary();
    table.integer('user_id').unsigned().notNullable().unique();
    table.string('address').notNullable().unique();
    table.integer('balance').notNullable().defaultTo(0);
    table.string('currency').notNullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

    table.foreign('user_id').references('users.id').onDelete('CASCADE');
    table.check('balance >= 0');
  });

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
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('transactions');
  await knex.schema.dropTableIfExists('wallets');
  await knex.schema.dropTableIfExists('users');
};
