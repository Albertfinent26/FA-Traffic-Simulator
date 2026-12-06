import { DEFAULT_CONFIGURATION, validateConfiguration } from './simulator.js';
import { simulateDFA } from './automata.js';

export const STORAGE_KEYS = Object.freeze({ configuration: 'fa-traffic:v1:configuration', history: 'fa-traffic:v1:validation-history' });
const copy = value => JSON.parse(JSON.stringify(value));
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value,key));
export function validHistoryEntry(value, limit = 1000) {
  if (!exact(value,['input','length','status','finalState','timestampISO']) || typeof value.input !== 'string' ||
      Array.from(value.input).length > limit || value.length !== Array.from(value.input).length ||
      typeof value.timestampISO !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value.timestampISO) || !Number.isFinite(Date.parse(value.timestampISO))) return false;
  const result = simulateDFA(value.input);
  return result.status === value.status && result.finalState === value.finalState;
}
// Storage chỉ giữ cấu hình và bản tóm tắt kết quả; không sở hữu phiên DFA.
export function createStorage({ getStorage = () => globalThis.localStorage } = {}) {
  const memory = { configuration: copy(DEFAULT_CONFIGURATION), history: [] };
  const valid = (kind, value, limit = 1000) => kind === 'configuration' ? validateConfiguration(value).valid
    : Array.isArray(value) && value.length <= 50 && value.every(row => validHistoryEntry(row,limit));
  function load(kind) {
    try {
      const adapter = getStorage(); if (!adapter) throw new Error('Storage không khả dụng');
      const raw = adapter.getItem(STORAGE_KEYS[kind]);
      if (raw !== null) {
        const data = JSON.parse(raw);
        if (!exact(data,['schemaVersion','value']) || data.schemaVersion !== 1 || !valid(kind,data.value)) throw new Error('JSON/schema hoặc dữ liệu không hợp lệ');
        memory[kind] = copy(data.value);
      }
      return { value: copy(memory[kind]), persisted: true, message: raw === null ? 'Chưa có dữ liệu đã lưu.' : 'Đã khôi phục dữ liệu hợp lệ trên thiết bị.' };
    } catch (error) { return { value: copy(memory[kind]), persisted: false, message: `Không đọc được storage: ${error.message}. Dùng dữ liệu mặc định/RAM.` }; }
  }
  function save(kind, value) {
    if (!valid(kind,value,10000)) return { valid:false,persisted:false,message:'Dữ liệu không hợp lệ; không thay RAM hoặc storage.' };
    memory[kind] = copy(value);
    const kept = kind === 'history' ? value.filter(row => row.length <= 1000) : value;
    try {
      const adapter = getStorage(); if (!adapter) throw new Error('Storage không khả dụng');
      adapter.setItem(STORAGE_KEYS[kind],JSON.stringify({ schemaVersion:1,value:kept }));
      return { valid:true,persisted:true,message:kind === 'history' && kept.length < value.length ? 'Chuỗi >1.000 ký hiệu chỉ giữ trong RAM; các kết quả ngắn đã lưu.' : 'Đã lưu trên thiết bị.' };
    } catch (error) { return { valid:true,persisted:false,message:`Chưa lưu được: ${error.message}. Dữ liệu vẫn dùng trong RAM; có thể mất khi tải lại.` }; }
  }
  function clearHistory() {
    memory.history = [];
    try { const adapter=getStorage(); if(!adapter)throw new Error('Storage không khả dụng');adapter.removeItem(STORAGE_KEYS.history);return {persisted:true,message:'Đã xóa lịch sử; giữ nguyên cấu hình.'}; }
    catch(error){return {persisted:false,message:`Đã xóa trong RAM; không xóa được storage: ${error.message}. Dữ liệu cũ có thể xuất hiện sau reload.`};}
  }
  return Object.freeze({ loadConfiguration:()=>load('configuration'),saveConfiguration:value=>save('configuration',value),
    loadHistory:()=>load('history'),saveHistory:value=>save('history',value),clearHistory });
}
