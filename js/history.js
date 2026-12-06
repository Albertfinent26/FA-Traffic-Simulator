// Mỗi session kết thúc ghi một lần; chọn lịch sử chỉ nạp input và không chạy DFA.
export function mountHistory(root, validator, storage, { timestamp = () => new Date().toISOString() } = {}) {
  const loaded=storage.loadHistory();let records=loaded.value,lastSession=null,disposed=false;
  const document=root.ownerDocument,body=root.querySelector('[data-history-body]'),notice=root.querySelector('[data-history-status]');
  const render=()=>{
    body.replaceChildren(...records.map((row,index)=>{
      const tr=document.createElement('tr');
      for(const value of [row.timestampISO,row.input===''?'ε (rỗng)':row.input,row.length,row.status,row.finalState??'—']){const td=document.createElement('td');td.textContent=String(value);tr.append(td);}
      const td=document.createElement('td'),button=document.createElement('button');button.type='button';button.dataset.historyIndex=String(index);button.textContent='Nạp input';button.setAttribute('aria-label',`Nạp kết quả ${index+1}: ${row.length} ký hiệu, ${row.status}`);td.append(button);tr.append(td);return tr;
    }));root.querySelector('[data-history-count]').textContent=`${records.length}/50 kết quả trong phiên`;
  };
  notice.textContent=loaded.message;render();
  const unsubscribe=validator.subscribe(snapshot=>{
    if(!['complete','invalid'].includes(snapshot.status)||lastSession===snapshot.sessionId || typeof snapshot.input!=='string' || snapshot.length>10000)return;
    lastSession=snapshot.sessionId;
    records=[{input:snapshot.input,length:snapshot.length,status:snapshot.result,finalState:snapshot.finalState,timestampISO:timestamp()},...records].slice(0,50);
    const result=storage.saveHistory(records);notice.textContent=result.message;render();
  });
  const choose=event=>{const button=event.target.closest('[data-history-index]');if(!button)return;const row=records[Number(button.dataset.historyIndex)];if(row){validator.setInput(row.input);const input=root.querySelector('[data-validation-input]');input.focus();}};
  const clear=()=>{records=[];notice.textContent=storage.clearHistory().message;render();};
  body.addEventListener('click',choose);root.querySelector('[data-history-clear]').addEventListener('click',clear);
  return {getRecords:()=>records.map(row=>({...row})),dispose(){if(disposed)return;disposed=true;unsubscribe();body.removeEventListener('click',choose);root.querySelector('[data-history-clear]').removeEventListener('click',clear);}};
}
