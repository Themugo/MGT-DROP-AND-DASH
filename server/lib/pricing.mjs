/** Decimal-safe money helpers. Monetary values are represented as integer cents. */
export function parseQuantity(value) {
  const raw = String(value ?? '');
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(raw)) throw new TypeError('Quantity must be positive with at most three decimal places.');
  const [whole, fraction = ''] = raw.split('.');
  const milli = BigInt(whole) * 1000n + BigInt((fraction + '000').slice(0, 3));
  if (milli <= 0n || milli > 1000000000000n) throw new TypeError('Quantity is outside the supported range.');
  return milli;
}

export function calculateLinePrice({ quantity, unitRate, minimumQuantity = null, minimumCharge = null, roundingMode = 'none', roundingScale = 2 }) {
  const qty = parseQuantity(quantity);
  const rateText = String(unitRate ?? '');
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(rateText)) throw new TypeError('A configured unit rate is required.');
  const [whole, fraction = ''] = rateText.split('.');
  const rateCents = BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
  if (minimumQuantity !== null && minimumQuantity !== undefined && Number(minimumQuantity) > 0 && qty < parseQuantity(minimumQuantity)) throw new TypeError('Quantity is below the configured minimum.');
  const numerator = qty * rateCents;
  let cents = (numerator + 500n) / 1000n;
  if (minimumCharge !== null && minimumCharge !== undefined) {
    const min = String(minimumCharge);
    if (!/^\d{1,12}(\.\d{1,2})?$/.test(min)) throw new TypeError('Configured minimum charge is invalid.');
    const [a,b=''] = min.split('.');
    const minCents = BigInt(a) * 100n + BigInt((b + '00').slice(0,2));
    if (cents < minCents) cents = minCents;
  }
  if (cents > 99999999999999n) throw new RangeError('Calculated price exceeds the supported database money range.');
  const scale = Number(roundingScale);
  if (!Number.isInteger(scale) || scale < 0 || scale > 2) throw new TypeError('Unsupported monetary rounding scale.');
  if (roundingMode === 'ceil' && scale < 2) {
    const factor = 10n ** BigInt(2 - scale);
    cents = ((cents + factor - 1n) / factor) * factor;
  } else if (roundingMode === 'nearest' && scale < 2) {
    const factor = 10n ** BigInt(2 - scale);
    cents = ((cents + factor / 2n) / factor) * factor;
  } else if (!['none','ceil','nearest'].includes(roundingMode)) throw new TypeError('Unsupported rounding mode.');
  return { quantity: `${qty / 1000n}.${String(qty % 1000n).padStart(3,'0')}`, subtotal: `${cents / 100n}.${String(cents % 100n).padStart(2,'0')}`, cents: cents.toString() };
}

export function addMoney(...values) {
  const cents = values.reduce((sum, value) => {
    const raw = String(value ?? '0');
    if (!/^\d{1,12}(\.\d{1,2})?$/.test(raw)) throw new TypeError('Invalid monetary amount.');
    const [a,b=''] = raw.split('.');
    return sum + BigInt(a) * 100n + BigInt((b + '00').slice(0,2));
  }, 0n);
  return `${cents / 100n}.${String(cents % 100n).padStart(2,'0')}`;
}
