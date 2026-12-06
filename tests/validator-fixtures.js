// Oracle literal từ yêu cầu Phase5; không import core hoặc suy Expected từ production.
export const recognitionFixtures = [
  ['', 'q0', 'Accepted'], ['t','q1','Rejected'], ['tt','q2','Rejected'], ['ttt','q3','Rejected'],
  ['tttt','q0','Accepted'], ['tttttttt','q0','Accepted'], ['n','q4','Rejected'], ['e','q5','Rejected'],
  ['r','q0','Accepted'], ['nt','q4','Rejected'], ['et','q5','Rejected'], ['en','q4','Rejected'],
  ['ne','q5','Rejected'], ['ner','q0','Accepted'], ['nertttt','q0','Accepted'], ['trt','q1','Rejected'],
  ['T',null,'Invalid Input'], ['tx',null,'Invalid Input'], ['ε',null,'Invalid Input'], ['t t',null,'Invalid Input'],
];
export const tnerTrace = [
  {stepNumber:1,symbol:'t',from:'q0',to:'q1',expression:'δ(q0, t) = q1'},
  {stepNumber:2,symbol:'n',from:'q1',to:'q4',expression:'δ(q1, n) = q4'},
  {stepNumber:3,symbol:'e',from:'q4',to:'q5',expression:'δ(q4, e) = q5'},
  {stepNumber:4,symbol:'r',from:'q5',to:'q0',expression:'δ(q5, r) = q0'},
];
export const tnerPath = ['q0','q1','q4','q5','q0'];
