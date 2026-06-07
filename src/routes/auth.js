const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db/knex');
const { createWalletForUser } = require('../services/wallets');
const { isValidEmail, normalizeEmail, requireString } = require('../utils/validation');

const router = express.Router();

router.post('/register', async (req, res, next) => {
  const { email, password, name } = req.body || {};

  if (!requireString(email) || !requireString(password) || !isValidEmail(email)) {
    return res.status(400).json({ error: 'Invalid registration input' });
  }

  const normalizedEmail = normalizeEmail(email);

  try {
    const result = await db.transaction(async (trx) => {
      const existingUser = await trx('users').where({ email: normalizedEmail }).first('id');
      if (existingUser) {
        return { duplicate: true };
      }

      const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
      const [userId] = await trx('users').insert({
        email: normalizedEmail,
        password_hash: passwordHash,
        name: requireString(name) ? name.trim() : null
      });

      await createWalletForUser(trx, userId);
      const user = await trx('users').where({ id: userId }).first('id', 'email');
      return { user };
    });

    if (result.duplicate) {
      return res.status(409).json({ error: 'Email is already registered' });
    }

    return res.status(201).json({ user: result.user });
  } catch (error) {
    if (error && error.code === 'SQLITE_CONSTRAINT') {
      return res.status(409).json({ error: 'Email is already registered' });
    }

    return next(error);
  }
});

router.post('/login', async (req, res, next) => {
  const { email, password } = req.body || {};

  if (!requireString(email) || !requireString(password)) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  try {
    const user = await db('users').where({ email: normalizeEmail(email) }).first();
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = jwt.sign({ sub: user.id, email: user.email }, config.jwtSecret, {
      expiresIn: config.jwtExpiresIn
    });

    return res.status(200).json({
      token,
      user: {
        id: user.id,
        email: user.email
      }
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
