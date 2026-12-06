// Runner thuần, không phụ thuộc DOM hoặc oracle. Suite được truyền từ bên ngoài.
export function valuesEqual(actual, expected) {
  if (Object.is(actual, expected)) return true;
  if (actual === null || expected === null || typeof actual !== 'object' ||
      typeof expected !== 'object' || Array.isArray(actual) !== Array.isArray(expected)) return false;
  const actualKeys = Object.keys(actual);
  const expectedKeys = Object.keys(expected);
  return actualKeys.length === expectedKeys.length && expectedKeys.every(key =>
    Object.prototype.hasOwnProperty.call(actual, key) && valuesEqual(actual[key], expected[key]));
}

export function createTestRun(cases) {
  return cases.map(test => ({
    id: test.id, group: test.group, description: test.description,
    input: test.input, expected: test.expected, phase: test.phase || 2, requirementIds: test.requirementIds || [],
    actual: null, status: 'Not Run', error: null,
  }));
}

export function runAllTests(cases) {
  return cases.map(test => {
    const result = createTestRun([test])[0];
    const observations = [];
    const context = {
      equal(actual, expected, label) {
        observations.push({ label, expected, actual, pass: valuesEqual(actual, expected) });
      },
      notRun(label) {
        observations.push({ label, expected: 'Cần xác minh đầy đủ', actual: null, pass: null, status: 'Not Run' });
      },
      throws(operation, expectedCode, label) {
        let actual = 'NO_EXCEPTION';
        try { operation(); } catch (error) { actual = error.code || error.name || String(error); }
        context.equal(actual, expectedCode, label);
      },
    };
    try {
      test.execute(context);
      const failures = observations.filter(item => item.pass === false);
      // Không có assertion cũng không được tính Pass.
      const pending = observations.filter(item => item.status === 'Not Run');
      result.status = failures.length > 0 || observations.length === 0 ? 'Fail' : pending.length > 0 ? 'Not Run' : 'Pass';
      if (result.status === 'Not Run') result.error = pending.map(item => item.label).join('; ');
      if (result.status === 'Fail') {
        result.error = failures.map(item => item.label).join('; ') || 'Ca thử không có assertion.';
      }
    } catch (error) {
      result.status = 'Fail';
      result.error = `${error.name || 'Error'}: ${error.message || String(error)}`;
    }
    result.actual = observations;
    return result;
  });
}

export function summarizeResults(results) {
  const passed = results.filter(result => result.status === 'Pass').length;
  const failed = results.filter(result => result.status === 'Fail').length;
  const notRun = results.filter(result => result.status === 'Not Run').length;
  const executed = passed + failed;
  return {
    total: results.length, executed, passed, failed, notRun,
    passRate: executed === 0 ? null : passed / executed * 100,
  };
}
