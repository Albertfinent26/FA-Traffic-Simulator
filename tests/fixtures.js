// Oracle độc lập, chép từ PLAN §4; tuyệt đối không import core.
export const expectedStates = ['q0', 'q1', 'q2', 'q3', 'q4', 'q5'];
export const expectedAlphabet = ['t', 'n', 'e', 'r'];

export const transitionFixtures = [
  ['T01', 'q0', 't', 'q1'], ['T02', 'q0', 'n', 'q4'],
  ['T03', 'q0', 'e', 'q5'], ['T04', 'q0', 'r', 'q0'],
  ['T05', 'q1', 't', 'q2'], ['T06', 'q1', 'n', 'q4'],
  ['T07', 'q1', 'e', 'q5'], ['T08', 'q1', 'r', 'q0'],
  ['T09', 'q2', 't', 'q3'], ['T10', 'q2', 'n', 'q4'],
  ['T11', 'q2', 'e', 'q5'], ['T12', 'q2', 'r', 'q0'],
  ['T13', 'q3', 't', 'q0'], ['T14', 'q3', 'n', 'q4'],
  ['T15', 'q3', 'e', 'q5'], ['T16', 'q3', 'r', 'q0'],
  ['T17', 'q4', 't', 'q4'], ['T18', 'q4', 'n', 'q4'],
  ['T19', 'q4', 'e', 'q5'], ['T20', 'q4', 'r', 'q0'],
  ['T21', 'q5', 't', 'q5'], ['T22', 'q5', 'n', 'q4'],
  ['T23', 'q5', 'e', 'q5'], ['T24', 'q5', 'r', 'q0'],
];

export const outputFixtures = [
  ['O01', 'q0', { northSouth: 'green', eastWest: 'red' }],
  ['O02', 'q1', { northSouth: 'yellow', eastWest: 'red' }],
  ['O03', 'q2', { northSouth: 'red', eastWest: 'green' }],
  ['O04', 'q3', { northSouth: 'red', eastWest: 'yellow' }],
  ['O05', 'q4', { northSouth: 'flashingYellow', eastWest: 'flashingYellow' }],
  ['O06', 'q5', { northSouth: 'red', eastWest: 'red' }],
];

// Path là literal từ việc duyệt đặc tả bằng tay, không sinh qua δ đang thử.
export const stringFixtures = [
  ['S01', '', 'Accepted', ['q0']],
  ['S02', 't', 'Rejected', ['q0', 'q1']],
  ['S03', 'tt', 'Rejected', ['q0', 'q1', 'q2']],
  ['S04', 'ttt', 'Rejected', ['q0', 'q1', 'q2', 'q3']],
  ['S05', 'tttt', 'Accepted', ['q0', 'q1', 'q2', 'q3', 'q0']],
  ['S06', 'tttttttt', 'Accepted', ['q0', 'q1', 'q2', 'q3', 'q0', 'q1', 'q2', 'q3', 'q0']],
  ['S07', 'nr', 'Accepted', ['q0', 'q4', 'q0']],
  ['S08', 'er', 'Accepted', ['q0', 'q5', 'q0']],
  ['S09', 'tner', 'Accepted', ['q0', 'q1', 'q4', 'q5', 'q0']],
  ['S10', 'ttn', 'Rejected', ['q0', 'q1', 'q2', 'q4']],
  ['S11', 'ntt', 'Rejected', ['q0', 'q4', 'q4', 'q4']],
  ['S12', 'ett', 'Rejected', ['q0', 'q5', 'q5', 'q5']],
  ['S13', 'en', 'Rejected', ['q0', 'q5', 'q4']],
  ['S15', 'r', 'Accepted', ['q0', 'q0']],
  ['S16', 'n', 'Rejected', ['q0', 'q4']],
  ['S17', 'e', 'Rejected', ['q0', 'q5']],
  ['S18', 'nn', 'Rejected', ['q0', 'q4', 'q4']],
  ['S19', 'ee', 'Rejected', ['q0', 'q5', 'q5']],
  ['S20', 'rr', 'Accepted', ['q0', 'q0', 'q0']],
];

// [input, độ dài code point, [[ký hiệu lỗi, vị trí 1-based], ...]]
export const invalidStringFixtures = [
  ['S14', [['tx', 2, [['x', 2]]]]],
  ['S21', [['ε', 1, [['ε', 1]]], ['tεr', 3, [['ε', 2]]]]],
  ['S22', [[' ', 1, [[' ', 1]]], ['t t', 3, [[' ', 2]]]]],
  ['S23', [['T', 1, [['T', 1]]]]],
  ['S24', [['t\nr', 3, [['\n', 2]]]]],
  ['S25', [['t🙂', 2, [['🙂', 2]]]]],
];

export const safetyFixtures = [
  ['green', 'green', ['GREEN_GREEN']],
  ['green', 'yellow', ['GREEN_YELLOW']],
  ['yellow', 'green', ['YELLOW_GREEN']],
  ['green', 'flashingYellow', ['GREEN_YELLOW']],
  ['flashingYellow', 'green', ['YELLOW_GREEN']],
];

export const reachabilityWitnesses = {
  q0: '', q1: 't', q2: 'tt', q3: 'ttt', q4: 'n', q5: 'e',
};
