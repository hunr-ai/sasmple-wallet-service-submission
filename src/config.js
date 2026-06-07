require('dotenv').config();

const { parseMoneyToMinor } = require('./utils/money');

const initialWalletBalance = parseMoneyToMinor(process.env.INITIAL_WALLET_BALANCE || '1000.00');

module.exports = {
  env: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 3000),
  jwtSecret: process.env.JWT_SECRET || 'development-only-secret',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1h',
  currency: process.env.PLATFORM_CURRENCY || 'USD',
  initialWalletBalance,
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 10)
};
