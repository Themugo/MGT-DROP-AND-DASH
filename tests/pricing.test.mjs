import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateLinePrice, addMoney, parseQuantity } from '../server/lib/pricing.mjs';

test('per-unit pricing is decimal safe', () => assert.equal(calculateLinePrice({quantity:'1.250',unitRate:'125.50'}).subtotal,'156.88'));
test('minimum charge is applied', () => assert.equal(calculateLinePrice({quantity:'1',unitRate:'10',minimumCharge:'75'}).subtotal,'75.00'));
test('ceil rounding is applied to configured scale', () => assert.equal(calculateLinePrice({quantity:'1',unitRate:'10.01',roundingMode:'ceil',roundingScale:0}).subtotal,'11.00'));
test('negative, zero and malformed quantities are rejected', () => { for (const q of ['0','-1','1.0000','abc']) assert.throws(() => parseQuantity(q)); });
test('money addition uses integer cents', () => assert.equal(addMoney('10.10','0.20','1.05'),'11.35'));
test('missing unit rate is rejected', () => assert.throws(() => calculateLinePrice({quantity:'1',unitRate:null})));

test('money range overflow is rejected before persistence', () => assert.throws(() => calculateLinePrice({quantity:'999999999',unitRate:'999999999999.99'})));
