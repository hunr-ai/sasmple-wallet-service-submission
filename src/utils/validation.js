function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function normalizeEmail(email) {
  return String(email).trim().toLowerCase();
}

function requireString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

module.exports = {
  isValidEmail,
  normalizeEmail,
  requireString
};
