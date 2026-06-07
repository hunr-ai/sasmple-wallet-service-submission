process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.INITIAL_WALLET_BALANCE = '1000.00';
process.env.PLATFORM_CURRENCY = 'USD';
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

describe('wallet access', () => {
  test('requires authorization and returns a stable wallet', async () => {
    const unauthorized = await request(app).get('/wallet');
    expect(unauthorized.status).toBe(401);
    expect(unauthorized.body.error).toBeDefined();

    const { token } = await registerAndLogin('wallet@example.com');
    const first = await getWallet(token);
    const second = await getWallet(token);

    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ balance: 1000, currency: 'USD' });
    expect(first.body.address).toBeDefined();
    expect(second.body.address).toBe(first.body.address);
  });
});

describe('transfers and transaction history', () => {
  test('transfers funds atomically and shows history to both wallets', async () => {
    const sender = await registerAndLogin('sender@example.com');
    const receiver = await registerAndLogin('receiver@example.com');
    const senderWallet = await getWallet(sender.token);
    const receiverWallet = await getWallet(receiver.token);

    const transfer = await request(app)
      .post('/transactions/transfer')
      .set('Authorization', `Bearer ${sender.token}`)
      .send({ toAddress: receiverWallet.body.address, amount: 25.5 });

    expect(transfer.status).toBe(201);
    expect(transfer.body.transaction).toMatchObject({
      amount: 25.5,
      currency: 'USD',
      status: 'completed',
      senderAddress: senderWallet.body.address,
      receiverAddress: receiverWallet.body.address
    });
    expect(transfer.body.transaction.id).toBeDefined();

    const updatedSenderWallet = await getWallet(sender.token);
    const updatedReceiverWallet = await getWallet(receiver.token);
    expect(updatedSenderWallet.body.balance).toBe(974.5);
    expect(updatedReceiverWallet.body.balance).toBe(1025.5);

    const senderHistory = await request(app)
      .get('/wallet/transactions')
      .set('Authorization', `Bearer ${sender.token}`);
    const receiverHistory = await request(app)
      .get('/wallet/transactions')
      .set('Authorization', `Bearer ${receiver.token}`);

    expect(senderHistory.status).toBe(200);
    expect(Array.isArray(senderHistory.body)).toBe(true);
    expect(senderHistory.body[0]).toMatchObject({
      id: transfer.body.transaction.id,
      amount: 25.5,
      currency: 'USD',
      status: 'completed',
      senderAddress: senderWallet.body.address,
      receiverAddress: receiverWallet.body.address
    });
    expect(senderHistory.body[0].createdAt).toBeDefined();
    expect(receiverHistory.body[0].id).toBe(transfer.body.transaction.id);
  });

  test('rejects invalid transfer inputs without changing balances', async () => {
    const sender = await registerAndLogin('bad-transfer-sender@example.com');
    const receiver = await registerAndLogin('bad-transfer-receiver@example.com');
    const senderWallet = await getWallet(sender.token);
    const receiverWallet = await getWallet(receiver.token);

    const invalidAmount = await request(app)
      .post('/transactions/transfer')
      .set('Authorization', `Bearer ${sender.token}`)
      .send({ toAddress: receiverWallet.body.address, amount: 0 });
    expect(invalidAmount.status).toBe(400);
    expect(invalidAmount.body.error).toBeDefined();

    const selfTransfer = await request(app)
      .post('/transactions/transfer')
      .set('Authorization', `Bearer ${sender.token}`)
      .send({ toAddress: senderWallet.body.address, amount: 1 });
    expect(selfTransfer.status).toBe(400);

    const unknownRecipient = await request(app)
      .post('/transactions/transfer')
      .set('Authorization', `Bearer ${sender.token}`)
      .send({ toAddress: 'wallet_missing', amount: 1 });
    expect(unknownRecipient.status).toBe(404);

    const insufficientFunds = await request(app)
      .post('/transactions/transfer')
      .set('Authorization', `Bearer ${sender.token}`)
      .send({ toAddress: receiverWallet.body.address, amount: 1000.01 });
    expect(insufficientFunds.status).toBe(409);

    const unchangedSenderWallet = await getWallet(sender.token);
    const unchangedReceiverWallet = await getWallet(receiver.token);
    const transactions = await db('transactions');

    expect(unchangedSenderWallet.body.balance).toBe(1000);
    expect(unchangedReceiverWallet.body.balance).toBe(1000);
    expect(transactions).toHaveLength(0);
  });

  test('requires authorization for transfers and history', async () => {
    const transfer = await request(app)
      .post('/transactions/transfer')
      .send({ toAddress: 'wallet_any', amount: 1 });
    const history = await request(app).get('/wallet/transactions');

    expect(transfer.status).toBe(401);
    expect(transfer.body.error).toBeDefined();
    expect(history.status).toBe(401);
    expect(history.body.error).toBeDefined();
  });
});
