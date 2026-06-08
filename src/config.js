require('dotenv').config();

const { parseMoneyToMinor } = require('./utils/money');

function parseInitialWalletBalance(value) {
  const normalizedValue = value || '0.00';
  if (/^0+(\.0{1,2})?$/.test(String(normalizedValue).trim())) {
    return 0;
  }

  return parseMoneyToMinor(normalizedValue);
}

const initialWalletBalance = parseInitialWalletBalance(process.env.INITIAL_WALLET_BALANCE);
const assetSymbol = String(process.env.PLATFORM_CURRENCY || process.env.ASSET_SYMBOL || 'USDC').trim().toUpperCase();

module.exports = {
  env: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 3000),
  jwtSecret: process.env.JWT_SECRET || 'development-only-secret',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1h',
  currency: assetSymbol,
  assetSymbol,
  initialWalletBalance,
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 10)
};
