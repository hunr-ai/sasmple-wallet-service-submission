const express = require('express');
const config = require('../config');
const db = require('../db/knex');
const requireAuth = require('../middleware/auth');
const { parseMoneyToMinor, minorToApiValue } = require('../utils/money');
const { getOrCreateWalletForUser } = require('../services/wallets');
const { requireString } = require('../utils/validation');

const router = express.Router();

function serializeTransaction(transaction) {
  return {
    id: transaction.id,
    amount: minorToApiValue(transaction.amount),
    currency: transaction.currency,
    status: transaction.status,
    senderAddress: transaction.senderAddress,
    receiverAddress: transaction.receiverAddress
  };
}

router.post('/transfer', requireAuth, async (req, res, next) => {
  const { toAddress, amount } = req.body || {};

  if (!requireString(toAddress) || amount === undefined || amount === null || amount === '') {
    return res.status(400).json({ error: 'toAddress and amount are required' });
  }

  let amountMinor;
  try {
    amountMinor = parseMoneyToMinor(amount);
  } catch (error) {
    return res.status(400).json({ error: 'Amount must be positive' });
  }

  try {
    const transfer = await db.transaction(async (trx) => {
      const senderWallet = await getOrCreateWalletForUser(trx, req.user.id);
      const receiverWallet = await trx('wallets').where({ address: String(toAddress).trim() }).first();

      if (!receiverWallet) {
        return { statusCode: 404, body: { error: 'Recipient wallet not found' } };
      }

      if (senderWallet.address === receiverWallet.address) {
        return { statusCode: 400, body: { error: 'Self-transfer is not allowed' } };
      }

      if (senderWallet.currency !== receiverWallet.currency || senderWallet.currency !== config.currency) {
        return { statusCode: 400, body: { error: 'Wallet currency mismatch' } };
      }

      if (senderWallet.balance < amountMinor) {
        return { statusCode: 409, body: { error: 'Insufficient funds' } };
      }

      await trx('wallets')
        .where({ id: senderWallet.id })
        .update({ balance: senderWallet.balance - amountMinor });

      await trx('wallets')
        .where({ id: receiverWallet.id })
        .update({ balance: receiverWallet.balance + amountMinor });

      const [transactionId] = await trx('transactions').insert({
        sender_wallet_id: senderWallet.id,
        receiver_wallet_id: receiverWallet.id,
        amount: amountMinor,
        currency: config.currency,
        status: 'completed'
      });

      const transaction = await trx('transactions')
        .where('transactions.id', transactionId)
        .join({ sender: 'wallets' }, 'transactions.sender_wallet_id', 'sender.id')
        .join({ receiver: 'wallets' }, 'transactions.receiver_wallet_id', 'receiver.id')
        .first(
          'transactions.id',
          'transactions.amount',
          'transactions.currency',
          'transactions.status',
          'sender.address as senderAddress',
          'receiver.address as receiverAddress'
        );

      return { statusCode: 201, body: { transaction: serializeTransaction(transaction) } };
    });

    return res.status(transfer.statusCode).json(transfer.body);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
