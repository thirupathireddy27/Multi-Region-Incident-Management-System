// Vector Clock operations

const BEFORE = 'BEFORE';
const AFTER = 'AFTER';
const CONCURRENT = 'CONCURRENT';
const EQUAL = 'EQUAL';

function compare(vc1, vc2) {
  let isLessOrEqual = true;
  let isGreaterOrEqual = true;
  let isStrictlyLess = false;
  let isStrictlyGreater = false;

  const allKeys = new Set([...Object.keys(vc1), ...Object.keys(vc2)]);

  for (const key of allKeys) {
    const val1 = vc1[key] || 0;
    const val2 = vc2[key] || 0;

    if (val1 < val2) {
      isGreaterOrEqual = false;
      isStrictlyLess = true;
    } else if (val1 > val2) {
      isLessOrEqual = false;
      isStrictlyGreater = true;
    }
  }

  if (isLessOrEqual && isGreaterOrEqual) return EQUAL;
  if (isLessOrEqual && isStrictlyLess) return BEFORE;
  if (isGreaterOrEqual && isStrictlyGreater) return AFTER;
  
  return CONCURRENT;
}

function merge(vc1, vc2) {
  const merged = {};
  const allKeys = new Set([...Object.keys(vc1), ...Object.keys(vc2)]);

  for (const key of allKeys) {
    const val1 = vc1[key] || 0;
    const val2 = vc2[key] || 0;
    merged[key] = Math.max(val1, val2);
  }

  return merged;
}

function increment(vc, regionId) {
  const next = { ...vc };
  next[regionId] = (next[regionId] || 0) + 1;
  return next;
}

module.exports = {
  BEFORE, AFTER, CONCURRENT, EQUAL,
  compare, merge, increment
};
