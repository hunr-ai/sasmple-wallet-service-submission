process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.INITIAL_WALLET_BALANCE = '0.00';
process.env.PLATFORM_CURRENCY = 'USDC';
process.env.BCRYPT_ROUNDS = '4';

const request = require('supertest');
const app = require('../src/app');
const { db, resetDatabase, closeDatabase } = require('./testDb');

async function registerAndLogin(email, password = 'Password123!', name = 'Test User') {
  const registration = await request(app)
    .post('/auth/register')
    .send({ email, password, name });

  const login = await request(app)
    .post('/auth/login')
    .send({ email, password });

  return {
    registration,
    login,
    token: login.body.token
  };
}

async function getWallet(token) {
  return request(app)
    .get('/wallet')
    .set('Authorization', `Bearer ${token}`);
}

async function deposit(token, txHash, amount, assetSymbol = 'USDC') {
  return request(app)
    .post('/wallet/deposits')
    .set('Authorization', `Bearer ${token}`)
    .send({ txHash, assetSymbol, amount });
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe('auth lifecycle', () => {
  test('registers a user and does not expose password material', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({ email: 'new@example.com', password: 'Password123!', name: 'New User' });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({ email: 'new@example.com' });
    expect(response.body.user.id).toBeDefined();
    expect(JSON.stringify(response.body)).not.toContain('password_hash');
  });

  test('rejects malformed registration and duplicate emails', async () => {
    const malformed = await request(app)
      .post('/auth/register')
      .send({ email: 'bad-email', password: 'Password123!' });

    expect(malformed.status).toBe(400);
    expect(malformed.body.error).toBeDefined();

    await request(app)
      .post('/auth/register')
      .send({ email: 'dupe@example.com', password: 'Password123!' })
      .expect(201);

    const duplicate = await request(app)
      .post('/auth/register')
      .send({ email: 'dupe@example.com', password: 'Password123!' });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toBeDefined();

    const users = await db('users').where({ email: 'dupe@example.com' });
    expect(users).toHaveLength(1);
  });

  test('logs in with valid credentials and rejects invalid credentials', async () => {
    await request(app)
      .post('/auth/register')
      .send({ email: 'login@example.com', password: 'Password123!' })
      .expect(201);

    const success = await request(app)
      .post('/auth/login')
      .send({ email: 'login@example.com', password: 'Password123!' });

    expect(success.status).toBe(200);
    expect(success.body.token).toBeDefined();
    expect(success.body.user.email).toBe('login@example.com');

    const failure = await request(app)
      .post('/auth/login')
      .send({ email: 'login@example.com', password: 'wrong-password' });

    expect(failure.status).toBe(401);
    expect(failure.body.error).toBeDefined();
  });
});

describe('wallet access and deposits', () => {
  test('requires authorization and returns a stable USDC wallet', async () => {
    const unauthorized = await request(app).get('/wallet');
    expect(unauthorized.status).toBe(401);
    expect(unauthorized.body.error).toBeDefined();

    const { token } = await registerAndLogin('wallet@example.com');
    const first = await getWallet(token);
    const second = await getWallet(token);

    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ balance: 0, assetSymbol: 'USDC' });
    expect(first.body.id).toBeDefined();
    expect(first.body.userId).toBeDefined();
    expect(second.body.id).toBe(first.body.id);
  });

  test('records a deposit and rejects duplicate txHash without double-crediting', async () => {
    const { token } = await registerAndLogin('deposit@example.com');

    const created = await deposit(token, 'tx-abc-1', '25.50');
    expect(created.status).toBe(201);
    expect(created.body.deposit).toMatchObject({ txHash: 'tx-abc-1', amount: 25.5, assetSymbol: 'USDC' });
    expect(created.body.deposit.id).toBeDefined();
    expect(created.body.wallet.balance).toBe(25.5);

    const walletAfterDeposit = await getWallet(token);
    expect(walletAfterDeposit.body.balance).toBe(25.5);

    const duplicate = await deposit(token, 'tx-abc-1', '25.50');
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toBeDefined();

    const walletAfterDuplicate = await getWallet(token);
    expect(walletAfterDuplicate.body.balance).toBe(25.5);

    const deposits = await db('deposits').where({ tx_hash: 'tx-abc-1' });
    expect(deposits).toHaveLength(1);
  });

  test('rejects unsupported assets, invalid amounts, and unauthorized deposits', async () => {
    const { token } = await registerAndLogin('bad-deposit@example.com');

    const unauthorized = await request(app)
      .post('/wallet/deposits')
      .send({ txHash: 'tx-no-auth', assetSymbol: 'USDC', amount: 1 });
    expect(unauthorized.status).toBe(401);
    expect(unauthorized.body.error).toBeDefined();

    const unsupportedAsset = await deposit(token, 'tx-eth', 1, 'ETH');
    expect(unsupportedAsset.status).toBe(400);
    expect(unsupportedAsset.body.error).toBeDefined();

    const invalidAmount = await deposit(token, 'tx-zero', 0);
    expect(invalidAmount.status).toBe(422);
    expect(invalidAmount.body.error).toBeDefined();

    const malformed = await request(app)
      .post('/wallet/deposits')
      .set('Authorization', `Bearer ${token}`)
      .send({ txHash: 'tx-missing-asset', amount: 1 });
    expect(malformed.status).toBe(400);
    expect(malformed.body.error).toBeDefined();

    const wallet = await getWallet(token);
    expect(wallet.body.balance).toBe(0);
  });
});

describe('transfers and transfer history', () => {
  test('transfers by recipientEmail and shows scoped history to sender and recipient', async () => {
    const sender = await registerAndLogin('sender@example.com');
    const recipient = await registerAndLogin('recipient@example.com');
    const unrelated = await registerAndLogin('unrelated@example.com');

    await deposit(sender.token, 'tx-fund-sender', '100.00');

    const transfer = await request(app)
      .post('/transfers')
      .set('Authorization', `Bearer ${sender.token}`)
      .send({ recipientEmail: 'recipient@example.com', amount: '25.50' });

    expect(transfer.status).toBe(201);
    expect(transfer.body.transfer).toMatchObject({
      status: 'completed',
      amount: 25.5
    });
    expect(transfer.body.transfer.id).toBeDefined();
    expect(transfer.body.senderWalletId).toBe(transfer.body.transfer.senderWalletId);
    expect(transfer.body.recipientWalletId).toBe(transfer.body.transfer.recipientWalletId);

    const senderWallet = await getWallet(sender.token);
    const recipientWallet = await getWallet(recipient.token);
    expect(senderWallet.body.balance).toBe(74.5);
    expect(recipientWallet.body.balance).toBe(25.5);

    const senderHistory = await request(app)
      .get('/transfers')
      .set('Authorization', `Bearer ${sender.token}`);
    const recipientHistory = await request(app)
      .get('/transfers')
      .set('Authorization', `Bearer ${recipient.token}`);
    const unrelatedHistory = await request(app)
      .get('/transfers')
      .set('Authorization', `Bearer ${unrelated.token}`);

    expect(senderHistory.status).toBe(200);
    expect(senderHistory.body.transfers[0]).toMatchObject({
      id: transfer.body.transfer.id,
      amount: 25.5,
      status: 'completed',
      direction: 'sent'
    });
    expect(recipientHistory.body.transfers[0].id).toBe(transfer.body.transfer.id);
    expect(recipientHistory.body.transfers[0].direction).toBe('received');
    expect(unrelatedHistory.body.transfers).toEqual([]);
  });

  test('transfers by recipientWalletId', async () => {
    const sender = await registerAndLogin('wallet-id-sender@example.com');
    const recipient = await registerAndLogin('wallet-id-recipient@example.com');
    const recipientWallet = await getWallet(recipient.token);

    await deposit(sender.token, 'tx-wallet-id-sender', '10.00');

    const transfer = await request(app)
      .post('/transfers')
      .set('Authorization', `Bearer ${sender.token}`)
      .send({ recipientWalletId: recipientWallet.body.id, amount: '3.25' });

    expect(transfer.status).toBe(201);
    expect(transfer.body.transfer).toMatchObject({
      amount: 3.25,
      recipientWalletId: recipientWallet.body.id,
      status: 'completed'
    });

    const updatedRecipientWallet = await getWallet(recipient.token);
    expect(updatedRecipientWallet.body.balance).toBe(3.25);
  });

  test('rejects invalid transfers without changing balances', async () => {
    const sender = await registerAndLogin('bad-transfer-sender@example.com');
    const recipient = await registerAndLogin('bad-transfer-recipient@example.com');
    const senderWallet = await getWallet(sender.token);
    const recipientWallet = await getWallet(recipient.token);

    await deposit(sender.token, 'tx-bad-transfer-funding', '5.00');

    const invalidAmount = await request(app)
      .post('/transfers')
      .set('Authorization', `Bearer ${sender.token}`)
      .send({ recipientWalletId: recipientWallet.body.id, amount: 0 });
    expect(invalidAmount.status).toBe(422);

    const selfTransfer = await request(app)
      .post('/transfers')
      .set('Authorization', `Bearer ${sender.token}`)
      .send({ recipientWalletId: senderWallet.body.id, amount: 1 });
    expect(selfTransfer.status).toBe(400);

    const missingRecipient = await request(app)
      .post('/transfers')
      .set('Authorization', `Bearer ${sender.token}`)
      .send({ amount: 1 });
    expect(missingRecipient.status).toBe(400);

    const unknownRecipient = await request(app)
      .post('/transfers')
      .set('Authorization', `Bearer ${sender.token}`)
      .send({ recipientWalletId: 99999, amount: 1 });
    expect(unknownRecipient.status).toBe(422);

    const insufficientFunds = await request(app)
      .post('/transfers')
      .set('Authorization', `Bearer ${sender.token}`)
      .send({ recipientWalletId: recipientWallet.body.id, amount: '5.01' });
    expect(insufficientFunds.status).toBe(422);

    const unchangedSenderWallet = await getWallet(sender.token);
    const unchangedRecipientWallet = await getWallet(recipient.token);
    const transfers = await db('transfers');

    expect(unchangedSenderWallet.body.balance).toBe(5);
    expect(unchangedRecipientWallet.body.balance).toBe(0);
    expect(transfers).toHaveLength(0);
  });

  test('requires authorization for transfers and history', async () => {
    const transfer = await request(app)
      .post('/transfers')
      .send({ recipientEmail: 'any@example.com', amount: 1 });
    const history = await request(app).get('/transfers');

    expect(transfer.status).toBe(401);
    expect(transfer.body.error).toBeDefined();
    expect(history.status).toBe(401);
    expect(history.body.error).toBeDefined();
  });
});

describe('runtime hardening', () => {
  test('does not emit permissive CORS headers by default', async () => {
    const response = await request(app)
      .get('/health')
      .set('Origin', 'https://example.com');

    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});
