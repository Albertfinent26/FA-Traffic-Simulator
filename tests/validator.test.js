import { createValidator, validateUIInput } from '../js/validator.js';
import { simulateDFA } from '../js/automata.js';
import { createFakeClock } from './fake-clock.js';
import { recognitionFixtures, tnerTrace, tnerPath } from './validator-fixtures.js';
import { createValidatorDOMTests } from './validator-dom.test.js';

const setup = input => { const clock = createFakeClock(); const validator = createValidator(clock); validator.setInput(input); return { clock, validator }; };
export function createValidatorTests({ createRoot = null } = {}) {
  const cases = [];
  const add = (id, description, input, expected, execute) => cases.push({ id, phase:5, group:`Phase 5 · ${id.startsWith('V') ? 'Bổ sung' : 'Chính thức'}`, requirementIds:['FR-021','FR-022','FR-023','FR-024','FR-025'], description, input, expected, execute });
  add('F21','Step','tner, bốn lần Step và lần thứ năm','q1,q4,q5,q0; cursor 1..4; kết quả chỉ ở cuối Accepted; lần 5 không tạo dòng',c=>{
    const {validator:v}=setup('tner');
    for(let i=0;i<4;i++){const s=v.step();c.equal([s.cursor,s.currentState,s.result],[i+1,tnerPath[i+1],i===3?'Accepted':null],`Step${i+1}`);}
    v.step();c.equal(v.getResult().trace,tnerTrace,'Trace oracle, lần5 không thêm dòng');c.equal(v.getResult().path,tnerPath,'Path oracle');v.dispose();
  });
  add('F22','Auto/Pause','tner Auto, pause sau 2 ký hiệu, tiếp tục Auto','Giữ q4/cursor2 khi pause; tiếp đúng e,r; trace bằng F21',c=>{
    const {validator:v,clock}=setup('tner');v.auto();clock.advance(1000);v.pause();const before=v.getSnapshot();clock.advance(60000);c.equal(v.getSnapshot(),before,'Pause giữ toàn snapshot');c.equal([before.currentState,before.cursor],['q4',2],'Pause tại q4');v.auto();clock.advance(1000);c.equal(v.getResult().trace,tnerTrace,'Auto cùng trace oracle');c.equal(v.getSnapshot().result,'Accepted','Hết chuỗi');v.dispose();
  });
  add('F23','Reset/sửa input','Auto tner đang chạy, Reset; sửa thành tt; callback cũ đến','Reset giữ input, cursor0 q0; sửa hủy phiên cũ; không có ký hiệu cũ chen vào tt',c=>{
    const {validator:v,clock}=setup('tner');v.auto();clock.advance(500);const stale=clock.capture();v.reset();c.equal([v.getSnapshot().input,v.getSnapshot().cursor,v.getSnapshot().currentState],['tner',0,'q0'],'Reset giữ chuỗi về đầu');v.setInput('tt');stale();c.equal(v.getResult().trace,[],'Callback cũ không chạy');v.auto();clock.advance(1000);c.equal([v.getSnapshot().currentState,v.getSnapshot().cursor,v.getSnapshot().result],['q2',2,'Rejected'],'Chỉ tiêu thụ tt');v.dispose();
  });
  add('F24','Repeated Auto/hoàn tất','Auto 100 lần; ε; chạy đến cuối rồi Step/Auto','Một scheduler validator; ε hoàn tất 0 bước; sau cuối không sinh thêm transition',c=>{
    for(const input of ['','tner']){const {validator:v,clock}=setup(input);for(let i=0;i<100;i++)v.auto();c.equal(clock.activeCount(),input?1:0,'Một/zero scheduler');clock.advance(2000);const result=v.getResult();v.step();v.auto();c.equal(v.getResult(),result,'Không thêm bước sau hết');c.equal(clock.activeCount(),0,'Hết không còn lịch');c.equal(result.trace.length,input.length,'Đủ bước, ε0');v.dispose();}
  });
  add('V01','Nhận dạng oracle yêu cầu','20 chuỗi bắt buộc qua Validate, Step và Auto','Đích/status literal; hợp lệ n trace và n+1 path; invalid không partial',c=>{
    for(const [input,state,status] of recognitionFixtures)for(const method of ['validate','step','auto']){
      const {validator:v,clock}=setup(input);if(method==='validate')v.validate();else if(method==='auto'){v.auto();clock.advance(Array.from(input).length*500);}else for(let i=0;i<Math.max(1,Array.from(input).length);i++)v.step();
      const r=v.getResult();c.equal([r.finalState,r.status],[state,status],`${method}:${JSON.stringify(input)}`);c.equal([r.trace.length,r.path.length],status==='Invalid Input'?[0,0]:[input.length,input.length+1],'Độ dài trace/path');v.dispose();
    }
  });
  add('V02','Unicode / không chuẩn hóa','t😀 T\nε; whitespace; sai kiểu','Mọi lỗi theo code point từ1; final=null, trace/path rỗng; không trim/case',c=>{
    const {validator:v}=setup('t😀 T\nε');v.validate();const r=v.getResult();c.equal(r.errors.map(e=>[e.symbol,e.position]),[['😀',2],[' ',3],['T',4],['\n',5],['ε',6]],'Vị trí code point độc lập');c.equal([r.finalState,r.path,r.trace],[null,[],[]],'Không partial');
    for(const input of [' ','\n','\t','T',null,{},42]){v.setInput(input);v.validate();c.equal(v.getResult().status,'Invalid Input','Giữ input hoặc INVALID_TYPE');}
    c.equal(v.getResult().errors[0].code,'INVALID_TYPE','Lỗi kiểu');v.dispose();
  });
  add('V03','Giới hạn Unicode chỉ ở UI','10000t;10001t;9999t+emoji; core10001t','UI giữ input vượt giới hạn; core không bị giới hạn; code point không UTF16',c=>{
    c.equal(validateUIInput('t'.repeat(9999)+'😀').length,10000,'Emoji một code point');c.equal(validateUIInput('t'.repeat(9999)+'😀').overLimit,false,'Không lỗi độ dài UTF16');
    const {validator:v}=setup('t'.repeat(10001));v.validate();c.equal([v.getSnapshot().status,v.getSnapshot().result,v.getResult().trace.length],['limit',null,0],'Không gắn Rejected khi quá giới hạn');c.equal(v.getSnapshot().input.length,10001,'Không cắt');c.equal(simulateDFA('t'.repeat(10001)).finalState,'q1','Core không giới hạn UI');v.dispose();
  });
  add('V04','Callback cũ/late/dispose','Pause/Reset/edit/Validate/dispose; callback giữ lại; late100s','Không stale hoặc double consumption; late chỉ1 ký hiệu; một handle',c=>{
    for(const action of ['pause','reset','setInput','validate','dispose']){
      const {validator:v,clock}=setup('tner');v.auto();const old=clock.capture();if(action==='setInput')v.setInput('tt');else v[action]();const before=v.getResult();old();c.equal(v.getResult(),before,'Callback vô hiệu sau '+action);v.dispose();c.equal(clock.activeCount(),0,'Dispose hủy lịch');
    }
    const {validator:v,clock}=setup('tner');v.auto();const used=clock.capture();clock.elapse(100000);clock.runNextLate();used();c.equal(v.getSnapshot().cursor,1,'Không catch-up hoặc phát lại callback');c.equal(clock.activeCount(),1,'Chỉ một lịch mới');v.dispose();c.throws(()=>v.step(),'Error','Sau dispose từ chối mutation');
  });
  add('V05','Snapshot/trace bất biến và giới hạn trang','tner; mutate result; page invalid','Không mutation internal; page bounded; RangeError khi chỉ số sai',c=>{
    const {validator:v}=setup('tner');v.validate();c.throws(()=>{v.getResult().trace[0].to='q5';},'TypeError','Frozen trace');c.throws(()=>{v.getResult().path.push('q5');},'TypeError','Frozen path');c.equal(v.getResult().trace,tnerTrace,'Oracle giữ nguyên');c.throws(()=>v.getTracePage(-1),'RangeError','Sai trang');v.dispose();
  });
  add('V06','Acceptance không phải Safety','ttttt Step4 rồi Step5; n/e; r','q0 trung gian chưa kết luận; q1/q4/q5 Rejected vẫn model safe',c=>{
    const {validator:v}=setup('ttttt');for(let i=0;i<4;i++)v.step();c.equal([v.getSnapshot().currentState,v.getSnapshot().result,v.getSnapshot().finalState],['q0',null,null],'Không kết luận giữa chuỗi');v.step();c.equal([v.getSnapshot().result,v.getSnapshot().modelSafety],['Rejected',true],'q1 rejected safe');for(const input of ['n','e','r']){v.setInput(input);v.validate();c.equal(v.getSnapshot().modelSafety,true,'Safety không lấy F');}v.dispose();
  });
  return [...cases,...createValidatorDOMTests({createRoot})];
}
