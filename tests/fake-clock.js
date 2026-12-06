// Chỉ dùng trong test: tiến clock riêng với việc chạy callback để tạo độ trễ/race.
export function createFakeClock() {
  let time = 0;
  let nextId = 0;
  let peak = 0;
  const jobs = new Map();
  const now = () => time;
  function schedule(callback, delay) {
    const id = ++nextId;
    jobs.set(id, { callback, at: time + delay });
    peak = Math.max(peak, jobs.size);
    return id;
  }
  const cancel = id => jobs.delete(id);
  function elapse(ms) {
    if (!Number.isFinite(ms) || ms < 0) throw new RangeError('Clock chỉ tiến về trước.');
    time += ms;
  }
  function nextJob() {
    return [...jobs.entries()].sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
  }
  function advance(ms) {
    const end = time + ms;
    if (!Number.isFinite(ms) || ms < 0) throw new RangeError('Clock chỉ tiến về trước.');
    let job = nextJob();
    while (job && job[1].at <= end) {
      time = Math.max(time, job[1].at);
      jobs.delete(job[0]);
      job[1].callback();
      job = nextJob();
    }
    time = end;
  }
  function runNextLate() {
    const job = nextJob();
    if (!job || job[1].at > time) throw new Error('Chưa có callback đến hạn.');
    jobs.delete(job[0]);
    job[1].callback();
  }
  return {
    now, schedule, cancel, elapse, advance, runNextLate,
    activeCount: () => jobs.size,
    peakCount: () => peak,
    capture: () => nextJob()?.[1].callback,
    delays: () => [...jobs.values()].map(job => job.at - time),
  };
}
