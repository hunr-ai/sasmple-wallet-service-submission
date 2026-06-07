const express = require('express');
const db = require('../db/knex');
const requireAuth = require('../middleware/auth');
const { getOrCreateWalletForUser } = require('../services/wallets');
const { minorToApiValue } = require('../utils/money');

const router = express.Router();

function walletResponse(wallet) {
  return {
    address: wallet.address,
    balance: minorToApiValue(wallet.balance),
    currency: wallet.currency
  };
}

function transactionResponse(transaction) {
  return {
    id: transaction.id,
    amount: minorToApiValue(transaction.amount),
    currency: transaction.currency,
    status: transaction.status,
    createdAt: new Date(transaction.created_at).toISOString(),
    senderAddress: transaction.senderAddress,
    receiverAddress: transaction.receiverAddress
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

router.get('/transactions', requireAuth, async (req, res, next) => {
  try {
    const wallet = await getOrCreateWalletForUser(db, req.user.id);
    const transactions = await db('transactions')
      .join({ sender: 'wallets' }, 'transactions.sender_wallet_id', 'sender.id')
      .join({ receiver: 'wallets' }, 'transactions.receiver_wallet_id', 'receiver.id')
      .where('transactions.sender_wallet_id', wallet.id)
      .orWhere('transactions.receiver_wallet_id', wallet.id)
      .select(
        'transactions.id',
        'transactions.amount',
        'transactions.currency',
        'transactions.status',
        'transactions.created_at',
        'sender.address as senderAddress',
        'receiver.address as receiverAddress'
      )
      .orderBy('transactions.created_at', 'desc')
      .orderBy('transactions.id', 'desc');

    return res.status(200).json(transactions.map(transactionResponse));
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
