const express = require('express');
const db = require('../db/knex');
const requireAuth = require('../middleware/auth');
const { getOrCreateWalletForUser } = require('../services/wallets');
const config = require('../config');
const { parseMoneyToMinor, minorToApiValue } = require('../utils/money');
const { requireString } = require('../utils/validation');

const router = express.Router();

function walletResponse(wallet) {
  return {
    id: wallet.id,
    userId: wallet.user_id,
    assetSymbol: wallet.asset_symbol,
    balance: minorToApiValue(wallet.balance),
    address: wallet.address
  };
}

function depositResponse(deposit) {
  return {
    id: deposit.id,
    txHash: deposit.tx_hash,
    amount: minorToApiValue(deposit.amount),
    assetSymbol: deposit.asset_symbol
  };
}

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const wallet = await getOrCreateWalletForUser(db, req.user.id);
    return res.status(200).json(walletResponse(wallet));
  } catch (error) {
    return next(error);
  }
});

router.post('/deposits', requireAuth, async (req, res, next) => {
  const { txHash, assetSymbol, amount } = req.body || {};

  if (!requireString(txHash) || !requireString(assetSymbol) || amount === undefined || amount === null || amount === '') {
    return res.status(400).json({ error: 'txHash, assetSymbol, and amount are required' });
  }

  if (String(assetSymbol).trim().toUpperCase() !== config.assetSymbol) {
    return res.status(400).json({ error: 'Unsupported asset' });
  }

  let amountMinor;
  try {
    amountMinor = parseMoneyToMinor(amount);
  } catch (error) {
    return res.status(422).json({ error: 'Amount must be positive' });
  }

  try {
    const result = await db.transaction(async (trx) => {
      const wallet = await getOrCreateWalletForUser(trx, req.user.id);
      const normalizedTxHash = String(txHash).trim();
      const existingDeposit = await trx('deposits').where({ tx_hash: normalizedTxHash }).first('id');

      if (existingDeposit) {
        return { statusCode: 409, body: { error: 'Deposit txHash already exists' } };
      }

      const [depositId] = await trx('deposits').insert({
        wallet_id: wallet.id,
        tx_hash: normalizedTxHash,
        amount: amountMinor,
        asset_symbol: config.assetSymbol
      });

      const updatedBalance = wallet.balance + amountMinor;
      await trx('wallets').where({ id: wallet.id }).update({ balance: updatedBalance });

      const deposit = await trx('deposits').where({ id: depositId }).first();
      const updatedWallet = await trx('wallets').where({ id: wallet.id }).first();

      return {
        statusCode: 201,
        body: {
          deposit: depositResponse(deposit),
          wallet: walletResponse(updatedWallet)
        }
      };
    });

    return res.status(result.statusCode).json(result.body);
  } catch (error) {
    if (error && error.code === 'SQLITE_CONSTRAINT') {
      return res.status(409).json({ error: 'Deposit txHash already exists' });
    }

    return next(error);
  }
});

module.exports = router;
