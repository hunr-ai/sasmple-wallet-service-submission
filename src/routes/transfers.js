const express = require('express');
const config = require('../config');
const db = require('../db/knex');
const requireAuth = require('../middleware/auth');
const { parseMoneyToMinor, minorToApiValue } = require('../utils/money');
const { getOrCreateWalletForUser } = require('../services/wallets');
const { normalizeEmail, requireString } = require('../utils/validation');

const router = express.Router();

function serializeTransfer(transfer, currentWalletId) {
  return {
    id: transfer.id,
    status: transfer.status,
    amount: minorToApiValue(transfer.amount),
    assetSymbol: transfer.asset_symbol,
    direction: currentWalletId ? (transfer.sender_wallet_id === currentWalletId ? 'sent' : 'received') : undefined,
    senderWalletId: transfer.sender_wallet_id,
    recipientWalletId: transfer.recipient_wallet_id,
    createdAt: transfer.created_at ? new Date(transfer.created_at).toISOString() : undefined
  };
}

async function findRecipientWallet(trx, recipientEmail, recipientWalletId) {
  if (requireString(recipientEmail)) {
    return trx('wallets')
      .join('users', 'wallets.user_id', 'users.id')
      .where('users.email', normalizeEmail(recipientEmail))
      .first('wallets.*');
  }

  return trx('wallets').where({ id: recipientWalletId }).first();
}

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const wallet = await getOrCreateWalletForUser(db, req.user.id);
    const transfers = await db('transfers')
      .where('sender_wallet_id', wallet.id)
      .orWhere('recipient_wallet_id', wallet.id)
      .select(
        'id',
        'status',
        'amount',
        'asset_symbol',
        'sender_wallet_id',
        'recipient_wallet_id',
        'created_at'
      )
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc');

    return res.status(200).json({ transfers: transfers.map((transfer) => serializeTransfer(transfer, wallet.id)) });
  } catch (error) {
    return next(error);
  }
});

router.post('/', requireAuth, async (req, res, next) => {
  const { recipientEmail, recipientWalletId, amount } = req.body || {};
  const hasRecipientEmail = requireString(recipientEmail);
  const hasRecipientWalletId = recipientWalletId !== undefined && recipientWalletId !== null && recipientWalletId !== '';

  if ((!hasRecipientEmail && !hasRecipientWalletId) || amount === undefined || amount === null || amount === '') {
    return res.status(400).json({ error: 'recipientEmail or recipientWalletId and amount are required' });
  }

  let amountMinor;
  try {
    amountMinor = parseMoneyToMinor(amount);
  } catch (error) {
    return res.status(422).json({ error: 'Amount must be positive' });
  }

  try {
    const result = await db.transaction(async (trx) => {
      const senderWallet = await getOrCreateWalletForUser(trx, req.user.id);
      const recipientWallet = await findRecipientWallet(trx, recipientEmail, recipientWalletId);

      if (!recipientWallet) {
        return { statusCode: 422, body: { error: 'Recipient wallet not found' } };
      }

      if (senderWallet.id === recipientWallet.id) {
        return { statusCode: 400, body: { error: 'Self-transfer is not allowed' } };
      }

      if (senderWallet.asset_symbol !== config.assetSymbol || recipientWallet.asset_symbol !== config.assetSymbol) {
        return { statusCode: 400, body: { error: 'Wallet asset mismatch' } };
      }

      if (senderWallet.balance < amountMinor) {
        return { statusCode: 422, body: { error: 'Insufficient funds' } };
      }

      await trx('wallets')
        .where({ id: senderWallet.id })
        .update({ balance: senderWallet.balance - amountMinor });

      await trx('wallets')
        .where({ id: recipientWallet.id })
        .update({ balance: recipientWallet.balance + amountMinor });

      const [transferId] = await trx('transfers').insert({
        sender_wallet_id: senderWallet.id,
        recipient_wallet_id: recipientWallet.id,
        amount: amountMinor,
        asset_symbol: config.assetSymbol,
        status: 'completed'
      });

      const transfer = await trx('transfers').where({ id: transferId }).first();

      return {
        statusCode: 201,
        body: {
          transfer: serializeTransfer(transfer, senderWallet.id),
          status: transfer.status,
          amount: minorToApiValue(transfer.amount),
          senderWalletId: transfer.sender_wallet_id,
          recipientWalletId: transfer.recipient_wallet_id
        }
      };
    });

    return res.status(result.statusCode).json(result.body);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
