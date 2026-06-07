const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db/knex');

async function requireAuth(req, res, next) {
  const authorization = req.get('authorization');

  if (!authorization || !authorization.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid authorization token' });
  }

  const token = authorization.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Missing or invalid authorization token' });
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret);
    const user = await db('users').where({ id: payload.sub }).first('id', 'email', 'name', 'created_at');

    if (!user) {
      return res.status(401).json({ error: 'Missing or invalid authorization token' });
    }

    req.user = user;
    return next();
  } catch (error) {
    return res.status(401).json({ error: 'Missing or invalid authorization token' });
  }
}

module.exports = requireAuth;
