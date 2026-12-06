// Khóa cả cấu trúc lồng nhau; caller không thể đổi mô hình dùng chung.
function deepFreeze(value) {
  for (const child of Object.values(value)) {
    if (child !== null && typeof child === 'object') deepFreeze(child);
  }
  return Object.freeze(value);
}

export const DFA = deepFreeze({
  states: ['q0', 'q1', 'q2', 'q3', 'q4', 'q5'],
  alphabet: ['t', 'n', 'e', 'r'],
  start: 'q0',
  accept: ['q0'],
  transitions: {
    q0: { t: 'q1', n: 'q4', e: 'q5', r: 'q0' },
    q1: { t: 'q2', n: 'q4', e: 'q5', r: 'q0' },
    q2: { t: 'q3', n: 'q4', e: 'q5', r: 'q0' },
    q3: { t: 'q0', n: 'q4', e: 'q5', r: 'q0' },
    q4: { t: 'q4', n: 'q4', e: 'q5', r: 'q0' },
    q5: { t: 'q5', n: 'q4', e: 'q5', r: 'q0' },
  },
});

// λ là ánh xạ đầu ra riêng, không phải thành phần thứ sáu của DFA.
const trafficOutputs = deepFreeze({
  q0: { northSouth: 'green', eastWest: 'red' },
  q1: { northSouth: 'yellow', eastWest: 'red' },
  q2: { northSouth: 'red', eastWest: 'green' },
  q3: { northSouth: 'red', eastWest: 'yellow' },
  q4: { northSouth: 'flashingYellow', eastWest: 'flashingYellow' },
  q5: { northSouth: 'red', eastWest: 'red' },
});
const lightColors = Object.freeze(['red', 'yellow', 'green', 'flashingYellow']);

export class DFAError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'DFAError';
    this.code = code;
  }
}

function requireState(state) {
  if (!DFA.states.includes(state)) {
    throw new DFAError('INVALID_STATE', 'Trạng thái phải thuộc Q.');
  }
}

export function getNextState(state, symbol) {
  requireState(state);
  if (!DFA.alphabet.includes(symbol)) {
    throw new DFAError('INVALID_SYMBOL', 'Ký hiệu phải thuộc Σ = {t, n, e, r}.');
  }
  return DFA.transitions[state][symbol];
}

export function validateInput(input) {
  if (typeof input !== 'string') {
    return {
      valid: false,
      length: null,
      errors: [{ code: 'INVALID_TYPE', symbol: null, position: null }],
    };
  }
  const errors = [];
  let length = 0;
  // for...of đếm Unicode code point, không đếm đơn vị mã UTF-16.
  // Duyệt hết để trả mọi lỗi; tuyệt đối không trim hoặc đổi chữ hoa.
  for (const symbol of input) {
    length += 1;
    if (!DFA.alphabet.includes(symbol)) {
      errors.push({ code: 'INVALID_SYMBOL', symbol, position: length });
    }
  }
  return { valid: errors.length === 0, length, errors };
}

export function checkAcceptance(state) {
  requireState(state);
  return DFA.accept.includes(state);
}

export function getTrafficLightOutput(state) {
  requireState(state);
  return trafficOutputs[state];
}

export function checkSafety(output) {
  if (output === null || typeof output !== 'object' || Array.isArray(output)) {
    throw new DFAError('INVALID_TYPE', 'Đầu ra đèn phải là một object.');
  }
  const keys = Reflect.ownKeys(output);
  if (keys.length !== 2 || !keys.includes('northSouth') || !keys.includes('eastWest') ||
      !lightColors.includes(output.northSouth) || !lightColors.includes(output.eastWest)) {
    throw new DFAError('INVALID_OUTPUT', 'Cần đúng hai trường northSouth/eastWest với màu hợp lệ.');
  }
  const { northSouth, eastWest } = output;
  const isYellow = color => color === 'yellow' || color === 'flashingYellow';
  const violations = [];
  // Vàng nhấp nháy là cảnh báo vàng, không phải tín hiệu cho phép đi.
  // Các bất biến dưới đây chỉ xét màu đèn; không dùng tập chấp nhận F.
  if (northSouth === 'green' && eastWest === 'green') violations.push('GREEN_GREEN');
  if (northSouth === 'green' && isYellow(eastWest)) violations.push('GREEN_YELLOW');
  if (isYellow(northSouth) && eastWest === 'green') violations.push('YELLOW_GREEN');
  return { safe: violations.length === 0, violations };
}

export function simulateDFA(input) {
  const validation = validateInput(input);
  if (!validation.valid) {
    return {
      input, length: validation.length, finalState: null, status: 'Invalid Input',
      path: [], trace: [], errors: validation.errors,
    };
  }

  // Chỉ bắt đầu δ̂ sau khi toàn bộ chuỗi hợp lệ. Mỗi lần gọi có state riêng.
  let currentState = DFA.start;
  const path = [currentState];
  const trace = [];
  let stepNumber = 0;
  for (const symbol of input) {
    const from = currentState;
    currentState = getNextState(from, symbol);
    stepNumber += 1;
    trace.push({
      stepNumber, symbol, from, to: currentState,
      expression: `δ(${from}, ${symbol}) = ${currentState}`,
    });
    path.push(currentState);
  }
  return {
    input, length: validation.length, finalState: currentState,
    status: checkAcceptance(currentState) ? 'Accepted' : 'Rejected',
    path, trace, errors: [],
  };
}
