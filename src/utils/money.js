function parseMoneyToMinor(value) {
  if (value === undefined || value === null || value === '') {
    throw new Error('Amount is required');
  }

  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error('Amount must be a finite number');
  }

  const stringValue = String(value).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(stringValue)) {
    throw new Error('Amount must be a positive decimal with up to two fractional digits');
  }

  const [whole, fractional = ''] = stringValue.split('.');
  const minor = Number(whole) * 100 + Number(fractional.padEnd(2, '0'));

  if (!Number.isSafeInteger(minor) || minor <= 0) {
    throw new Error('Amount must be positive');
  }

  return minor;
}

function minorToApiValue(minor) {
  return Number((Number(minor) / 100).toFixed(2));
}

module.exports = {
  parseMoneyToMinor,
  minorToApiValue
};
