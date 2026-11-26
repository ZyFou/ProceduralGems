import assert from 'node:assert/strict';
import test from 'node:test';
import { compareSemver, isSemver, parseSemver, sortNewestFirst } from '../src/semver.js';

test('parses valid SemVer strings', () => {
  assert.deepEqual(parseSemver('1.2.3'), { major: '1', minor: '2', patch: '3', prerelease: [], build: null });
  assert.deepEqual(parseSemver('2.0.0-beta.1+sha.5114f85'), {
    major: '2', minor: '0', patch: '0', prerelease: ['beta', '1'], build: 'sha.5114f85',
  });
  for (const version of ['0.0.0', '1.0.0-alpha', '1.0.0-0.3.7', '1.0.0-x-y-z.--', '1.0.0+20130313144700']) {
    assert.equal(isSemver(version), true, version);
  }
});

test('rejects strings that are not SemVer', () => {
  const invalid = ['', '1', '1.0', 'v1.0.0', '1.0.0.0', '01.0.0', '1.00.0', '1.0.0-', '1.0.0-01', '1.0.0-a..b', '1.0.0+', ' 1.0.0', '1.0.0 ', 'latest'];
  for (const version of invalid) assert.equal(isSemver(version), false, JSON.stringify(version));
  assert.equal(isSemver(100), false);
  assert.equal(isSemver(null), false);
  assert.equal(isSemver(`1.0.0-${'a'.repeat(64)}`), false);
});

test('orders prereleases exactly as the SemVer specification does', () => {
  const ascending = [
    '1.0.0-alpha',
    '1.0.0-alpha.1',
    '1.0.0-alpha.beta',
    '1.0.0-beta',
    '1.0.0-beta.2',
    '1.0.0-beta.11',
    '1.0.0-rc.1',
    '1.0.0',
  ];
  for (let index = 1; index < ascending.length; index += 1) {
    assert.equal(compareSemver(ascending[index - 1], ascending[index]), -1, `${ascending[index - 1]} < ${ascending[index]}`);
    assert.equal(compareSemver(ascending[index], ascending[index - 1]), 1);
  }
});

test('compares numeric parts as numbers, not strings', () => {
  assert.equal(compareSemver('1.9.0', '1.10.0'), -1);
  assert.equal(compareSemver('2.0.0', '1.99.99'), 1);
  assert.equal(compareSemver('1.0.9', '1.0.10'), -1);
  assert.equal(compareSemver('1.0.0-rc.9', '1.0.0-rc.10'), -1);
  assert.equal(compareSemver('1.0.0-1', '1.0.0-alpha'), -1, 'numeric identifiers rank below alphanumeric ones');
  assert.equal(compareSemver('99999999999999999999.0.0', '99999999999999999998.0.0'), 1);
});

test('ignores build metadata and reports equality', () => {
  assert.equal(compareSemver('1.2.3', '1.2.3'), 0);
  assert.equal(compareSemver('1.2.3+a', '1.2.3+b'), 0);
  assert.equal(compareSemver('1.2.3-rc.1+a', '1.2.3-rc.1'), 0);
});

test('throws on input that is not SemVer', () => {
  assert.throws(() => compareSemver('1.0', '1.0.0'), TypeError);
  assert.throws(() => compareSemver('1.0.0', 'nope'), TypeError);
});

test('sorts newest first without mutating the input', () => {
  const input = ['1.0.0', '2.0.0-beta.1', '0.9.12', '2.0.0', '1.10.0', '1.2.0', '2.0.0-beta.10', '2.0.0-alpha'];
  const sorted = sortNewestFirst(input);
  assert.deepEqual(sorted, ['2.0.0', '2.0.0-beta.10', '2.0.0-beta.1', '2.0.0-alpha', '1.10.0', '1.2.0', '1.0.0', '0.9.12']);
  assert.equal(input[0], '1.0.0');
  assert.deepEqual(
    sortNewestFirst([{ v: '1.0.0' }, { v: '1.0.1' }], (item) => item.v).map((item) => item.v),
    ['1.0.1', '1.0.0'],
  );
});
