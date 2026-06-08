const { nanoid } = require('nanoid');
const config = require('../config');

function createWalletAddress() {
  return `wallet_${nanoid(24)}`;
}

async function createWalletForUser(db, userId) {
  const address = createWalletAddress();
  const [walletId] = await db('wallets').insert({
    user_id: userId,
    address,
    balance: config.initialWalletBalance,
    asset_symbol: config.assetSymbol
  });

  return db('wallets').where({ id: walletId }).first();
}

async function getOrCreateWalletForUser(db, userId) {
  const existingWallet = await db('wallets').where({ user_id: userId }).first();
  if (existingWallet) {
    return existingWallet;
  }

  return createWalletForUser(db, userId);
}

module.exports = {
  createWalletForUser,
  getOrCreateWalletForUser
};
