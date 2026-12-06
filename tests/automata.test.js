import {
  DFA, getNextState, validateInput, checkAcceptance,
  getTrafficLightOutput, checkSafety, simulateDFA,
} from '../js/automata.js';
import {
  expectedStates, expectedAlphabet, transitionFixtures, outputFixtures,
  stringFixtures, invalidStringFixtures, safetyFixtures, reachabilityWitnesses,
} from './fixtures.js';

const safeResult = { safe: true, violations: [] };
const typeValidation = {
  valid: false, length: null,
  errors: [{ code: 'INVALID_TYPE', symbol: null, position: null }],
};

function checkInvalid(context, input, length, invalidSymbols) {
  const errors = invalidSymbols.map(([symbol, position]) => ({ code: 'INVALID_SYMBOL', symbol, position }));
  context.equal(validateInput(input), { valid: false, length, errors }, 'Toàn bộ lỗi và vị trí code point');
  context.equal(simulateDFA(input), {
    input, length, finalState: null, status: 'Invalid Input', path: [], trace: [], errors,
  }, 'Invalid Input không có finalState/path/trace một phần');
}

export function createAutomataTests(runner) {
  const cases = [];
  function add(id, description, input, expected, execute) {
    cases.push({ id, group: id.startsWith('X') ? 'Bổ sung' : 'Chính thức', description, input, expected, execute });
  }

  for (const [id, state, symbol, expected] of transitionFixtures) {
    add(id, `Phép chuyển δ(${state}, ${symbol})`, { state, symbol }, expected,
      context => context.equal(getNextState(state, symbol), expected, 'Trạng thái đích'));
  }

  add('U01', 'Từ chối state ngoài Q', ['q6', null], 'INVALID_STATE; model không đổi', context => {
    const before = JSON.stringify(DFA);
    for (const state of ['q6', null]) {
      context.throws(() => getNextState(state, 't'), 'INVALID_STATE', `State ${state}`);
    }
    context.equal(JSON.stringify(DFA), before, 'Không mutation');
  });
  add('U02', 'Symbol/type không đúng', ['x', 'Start', null, 42],
    'INVALID_SYMBOL hoặc INVALID_TYPE; không chuyển', context => {
      const before = JSON.stringify(DFA);
      for (const symbol of ['x', 'Start']) {
        context.throws(() => getNextState('q0', symbol), 'INVALID_SYMBOL', `Symbol ${symbol}`);
      }
      for (const input of [null, 42]) {
        context.equal(validateInput(input), typeValidation, 'Validation sai kiểu');
        context.equal(simulateDFA(input), {
          input, length: null, finalState: null, status: 'Invalid Input', path: [], trace: [],
          errors: typeValidation.errors,
        }, 'Recognition sai kiểu');
      }
      context.equal(JSON.stringify(DFA), before, 'Không mutation');
    });
  add('U03', 'Khóa sâu mô hình và output', 'Sửa/thêm/xóa/đổi prototype ở từng cấu trúc',
    'Mọi object/array lồng đều frozen; δ/λ giữ nguyên', context => {
      const before = JSON.stringify(DFA);
      function inspectFrozen(value, label) {
        context.equal(Object.isFrozen(value), true, `${label}: frozen`);
        for (const key of Object.keys(value)) {
          context.equal(Reflect.set(value, key, 'changed'), false, `${label}.${key}: không ghi`);
          context.equal(Reflect.deleteProperty(value, key), false, `${label}.${key}: không xóa`);
          const child = value[key];
          if (child !== null && typeof child === 'object') inspectFrozen(child, `${label}.${key}`);
        }
        context.equal(Reflect.set(value, 'extra', 'changed'), false, `${label}: không thêm`);
        context.equal(Reflect.setPrototypeOf(value, null), false, `${label}: không đổi prototype`);
        context.throws(() => Object.defineProperty(value, 'extra', { value: 1 }), 'TypeError', `${label}: không define`);
      }
      inspectFrozen(DFA, 'DFA');
      for (const [, state, expected] of outputFixtures) {
        inspectFrozen(getTrafficLightOutput(state), state);
        context.equal(getTrafficLightOutput(state), expected, `${state}: λ không đổi`);
      }
      context.equal(JSON.stringify(DFA), before, 'DFA không đổi');
      for (const [id, state, symbol, expected] of transitionFixtures) {
        context.equal(getNextState(state, symbol), expected, `${id} sau mutation`);
      }
    });

  for (const [id, state, expected] of outputFixtures) {
    add(id, `Ánh xạ λ(${state})`, state, expected,
      context => context.equal(getTrafficLightOutput(state), expected, 'Hai cấu hình màu'));
  }
  for (const [id, input, status, path] of stringFixtures) {
    const symbols = Array.from(input);
    const finalState = path[path.length - 1];
    // Chỉ định dạng trace từ path oracle literal, không gọi bảng/hàm production.
    const trace = symbols.map((symbol, index) => ({
      stepNumber: index + 1, symbol, from: path[index], to: path[index + 1],
      expression: `δ(${path[index]}, ${symbol}) = ${path[index + 1]}`,
    }));
    const expected = { input, length: symbols.length, finalState, status, path, trace, errors: [] };
    add(id, input === '' ? 'Chuỗi rỗng ε' : `Nhận dạng ${input}`, input, expected, context => {
      context.equal(validateInput(input), { valid: true, length: symbols.length, errors: [] }, 'Validation');
      context.equal(simulateDFA(input), expected, 'Kết quả, toàn bộ path và trace');
      context.equal(checkAcceptance(finalState), status === 'Accepted', 'Điều kiện F');
    });
  }
  for (const [id, samples] of invalidStringFixtures) {
    add(id, 'Chuỗi ngoài Σ', samples.map(sample => sample[0]),
      samples.map(([input, length, errors]) => ({
        input, length, status: 'Invalid Input', finalState: null, path: [], trace: [],
        errors: errors.map(([symbol, position]) => ({ code: 'INVALID_SYMBOL', symbol, position })),
      })), context => {
        for (const [input, length, errors] of samples) checkInvalid(context, input, length, errors);
      });
  }

  add('P01', 'Determinism', '24 cặp, mỗi cặp gọi ba lần',
    'Một scalar state đích ổn định; model không đổi', context => {
      const before = JSON.stringify(DFA);
      for (const state of expectedStates) for (const symbol of expectedAlphabet) {
        const target = getNextState(state, symbol);
        context.equal(typeof target, 'string', `${state}/${symbol}: scalar`);
        context.equal(getNextState(state, symbol), target, `${state}/${symbol}: lặp 2`);
        context.equal(getNextState(state, symbol), target, `${state}/${symbol}: lặp 3`);
      }
      context.equal(JSON.stringify(DFA), before, 'Không mutation');
    });
  add('P02', 'Completeness và bộ năm', 'DFA, toàn Q × Σ',
    'Đúng Q, Σ, q0, F={q0}; đúng 24 cặp không thêm/thiếu', context => {
      context.equal(Object.keys(DFA).sort(), ['accept', 'alphabet', 'start', 'states', 'transitions'], 'Năm trường');
      context.equal(DFA.states, expectedStates, 'Q');
      context.equal(DFA.alphabet, expectedAlphabet, 'Σ');
      context.equal(DFA.start, 'q0', 'Start');
      context.equal(DFA.accept, ['q0'], 'F');
      context.equal(Object.keys(DFA.transitions).sort(), expectedStates, 'Miền state');
      let count = 0;
      for (const state of expectedStates) {
        context.equal(Object.keys(DFA.transitions[state]).sort(), ['e', 'n', 'r', 't'], `${state}: miền symbol`);
        for (const symbol of expectedAlphabet) {
          context.equal(typeof getNextState(state, symbol), 'string', `${state}/${symbol}: tồn tại`);
          count += 1;
        }
      }
      context.equal(count, 24, 'Số cặp');
    });
  add('P03', 'Closure', 'Mọi target của 24 cặp', 'Tất cả đích thuộc Q', context => {
    for (const state of expectedStates) for (const symbol of expectedAlphabet) {
      context.equal(expectedStates.includes(getNextState(state, symbol)), true, `${state}/${symbol} ∈ Q`);
    }
  });
  add('P04', 'Reachability bằng BFS', 'Bắt đầu q0, duyệt mọi nhãn',
    reachabilityWitnesses, context => {
      const queue = ['q0'];
      const visited = new Set(queue);
      const witnesses = { q0: '' };
      // BFS: con trỏ đầu hàng đợi tránh shift O(V); mỗi nút/cạnh thăm một lần.
      for (let head = 0; head < queue.length; head += 1) {
        const state = queue[head];
        for (const symbol of expectedAlphabet) {
          const target = getNextState(state, symbol);
          if (!visited.has(target)) {
            visited.add(target);
            queue.push(target);
            witnesses[target] = witnesses[state] + symbol;
          }
        }
      }
      context.equal([...visited].sort(), expectedStates, 'Đủ sáu state');
      context.equal(witnesses, reachabilityWitnesses, 'Witness độc lập');
    });
  add('P05', 'Recoverability', 'Mỗi q nhận r', ['q0', 'q0', 'q0', 'q0', 'q0', 'q0'], context => {
    context.equal(expectedStates.map(state => getNextState(state, 'r')),
      ['q0', 'q0', 'q0', 'q0', 'q0', 'q0'], 'Một bước khôi phục');
  });
  add('P06', 'Safety trong mô hình', 'Sáu λ và năm cấu hình xung đột',
    'Sáu output safe; G/G, G/Y, Y/G, G/FY, FY/G vi phạm', context => {
      for (const state of expectedStates) {
        context.equal(checkSafety(getTrafficLightOutput(state)), safeResult, `${state}: bất biến màu`);
      }
      for (const [northSouth, eastWest, violations] of safetyFixtures) {
        context.equal(checkSafety({ northSouth, eastWest }), { safe: false, violations }, `${northSouth}/${eastWest}`);
      }
    });

  add('X01', 'Thu thập mọi lỗi Unicode trước nhận dạng', 't🙂X\nεr',
    'length=6; lỗi tại 2,3,4,5; không partial trace', context => {
      checkInvalid(context, 't🙂X\nεr', 6, [['🙂', 2], ['X', 3], ['\n', 4], ['ε', 5]]);
    });
  add('X02', 'Lõi không áp giới hạn UI 10.000', 'r lặp 10.001 lần',
    'Accepted q0; path 10.002; trace 10.001; mọi bước q0/r/q0', context => {
      const input = 'r'.repeat(10001);
      const result = simulateDFA(input);
      context.equal(validateInput(input), { valid: true, length: 10001, errors: [] }, 'Không giới hạn core');
      context.equal([result.status, result.finalState, result.length, result.path.length, result.trace.length],
        ['Accepted', 'q0', 10001, 10002, 10001], 'Kết quả và kích thước');
      context.equal(result.path.every(state => state === 'q0'), true, 'Mọi state');
      context.equal(result.trace.every((step, index) => step.stepNumber === index + 1 && step.symbol === 'r' &&
        step.from === 'q0' && step.to === 'q0' && step.expression === 'δ(q0, r) = q0'), true, 'Mọi bước');
    });
  add('X03', 'Lỗi state/symbol trên các API', 'q6/null/undefined/__proto__/constructor/object; symbol sai kiểu',
    'INVALID_STATE hoặc INVALID_SYMBOL; không coercion', context => {
      for (const state of ['q6', null, undefined, '__proto__', 'constructor', {}, new String('q0')]) {
        context.throws(() => getNextState(state, 't'), 'INVALID_STATE', 'getNextState');
        context.throws(() => checkAcceptance(state), 'INVALID_STATE', 'checkAcceptance');
        context.throws(() => getTrafficLightOutput(state), 'INVALID_STATE', 'getTrafficLightOutput');
      }
      for (const symbol of [null, undefined, 42, '', 'tt', 'T', 'ε', '__proto__', {}, new String('t')]) {
        context.throws(() => getNextState('q0', symbol), 'INVALID_SYMBOL', 'Symbol ngoài Σ');
      }
    });
  add('X04', 'Schema output sai', 'null, array, thiếu/thừa trường, màu lạ, trường kế thừa',
    'INVALID_TYPE cho non-object/array; INVALID_OUTPUT cho schema sai', context => {
      for (const output of [null, undefined, 'red', 42, []]) {
        context.throws(() => checkSafety(output), 'INVALID_TYPE', 'Kiểu output');
      }
      for (const output of [{}, { northSouth: 'red' }, { northSouth: 'blue', eastWest: 'red' },
        { northSouth: 'red', eastWest: 'red', extra: true },
        Object.create({ northSouth: 'red', eastWest: 'red' })]) {
        context.throws(() => checkSafety(output), 'INVALID_OUTPUT', 'Schema output');
      }
    });
  add('X05', 'Acceptance độc lập Safety', 'q0..q5; ε và r',
    'acceptance=[true,false,false,false,false,false]; mọi λ safe; ε 0 bước; r 1 bước', context => {
      context.equal(expectedStates.map(checkAcceptance), [true, false, false, false, false, false], 'F');
      context.equal(expectedStates.map(state => checkSafety(getTrafficLightOutput(state)).safe),
        [true, true, true, true, true, true], 'Safety');
      context.equal([simulateDFA('').trace.length, simulateDFA('r').trace.length], [0, 1], 'Accepted không chứng minh đủ vòng');
    });
  add('X06', 'Cách ly các lần gọi', 'Sửa result/path/trace/errors rồi gọi lại',
    'Kết quả mới và model không bị đổi', context => {
      const result = simulateDFA('t');
      result.path[0] = 'q5'; result.trace[0].to = 'q5'; result.errors.push('changed');
      const invalid = simulateDFA('x'); invalid.errors[0].position = 99;
      context.equal(simulateDFA('t'), {
        input: 't', length: 1, finalState: 'q1', status: 'Rejected', path: ['q0', 'q1'],
        trace: [{ stepNumber: 1, symbol: 't', from: 'q0', to: 'q1', expression: 'δ(q0, t) = q1' }], errors: [],
      }, 'Phiên mới độc lập');
      checkInvalid(context, 'x', 1, [['x', 1]]);
      context.equal(DFA.start, 'q0', 'Start không đổi');
    });
  add('X07', 'Không ép kiểu input thành chuỗi', 'undefined, object, array, boolean, boxed string',
    'INVALID_TYPE; length=null; không trace', context => {
      for (const input of [undefined, {}, ['t'], true, new String('t')]) {
        context.equal(validateInput(input), typeValidation, 'validateInput');
        const result = simulateDFA(input);
        context.equal([result.status, result.length, result.finalState, result.path, result.trace, result.errors],
          ['Invalid Input', null, null, [], [], typeValidation.errors], 'simulateDFA');
      }
    });
  add('X08', 'Runner bắt sai assertion và exception', 'Suite cô lập: đúng, sai, exception, không assertion',
    'Pass/Fail/Fail/Fail; ca nhiều assertion có một sai vẫn Fail; giữ Actual/error', context => {
      const samples = [
        { id: 'probe-pass', execute: c => c.equal(1, 1, 'Đúng') },
        { id: 'probe-fail', execute: c => { c.equal(1, 1, 'Đúng'); c.equal(2, 1, 'Sai có chủ đích'); } },
        { id: 'probe-throw', execute: () => { throw new Error('Exception có chủ đích'); } },
        { id: 'probe-empty', execute: () => {} },
      ];
      const results = runner.runAllTests(samples);
      context.equal(results.map(result => result.status), ['Pass', 'Fail', 'Fail', 'Fail'], 'Status thật');
      context.equal(results[1].actual[1].actual, 2, 'Giữ actual sai');
      context.equal(results[1].error, 'Sai có chủ đích', 'Tên assertion lỗi');
      context.equal(results[2].error, 'Error: Exception có chủ đích', 'Bắt exception');
      context.equal(results[3].error, 'Ca thử không có assertion.', 'Không Pass rỗng');
    });
  add('X09', 'Runner Not Run và mẫu số tỷ lệ', 'Chưa chạy; 8 Pass + 2 Fail + 5 Not Run',
    'Chưa chạy rate=null; total15/executed10/rate80%', context => {
      const initial = runner.createTestRun([{ id: 'probe' }]);
      context.equal(initial[0].status, 'Not Run', 'Status ban đầu');
      context.equal(initial[0].actual, null, 'Chưa có Actual');
      context.equal(runner.summarizeResults(initial),
        { total: 1, executed: 0, passed: 0, failed: 0, notRun: 1, passRate: null }, 'Không giả tỷ lệ');
      const results = [
        ...Array.from({ length: 8 }, () => ({ status: 'Pass' })),
        ...Array.from({ length: 2 }, () => ({ status: 'Fail' })),
        ...Array.from({ length: 5 }, () => ({ status: 'Not Run' })),
      ];
      context.equal(runner.summarizeResults(results),
        { total: 15, executed: 10, passed: 8, failed: 2, notRun: 5, passRate: 80 }, 'Tính trên ca thực chạy');
    });
  return cases.sort((left, right) => {
    const order = ['T', 'U', 'O', 'S', 'P', 'X'];
    return order.indexOf(left.id[0]) - order.indexOf(right.id[0]) || left.id.localeCompare(right.id);
  });
}
