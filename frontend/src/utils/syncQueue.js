// Background queue that sends board changes to the API one at a time, in the
// order they were made. The UI updates local state first and pushes a job here;
// the job's onSuccess swaps in what the server saved, onError rolls back.
//
// A network failure (ApiError status 0) keeps the job at the front and retries
// with backoff, so a dropped connection just delays saving. Any other error
// (400/403/404...) drops that job and moves on.

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createSyncQueue({ retryDelays = [1000, 2000, 5000, 10000], delay = wait } = {}) {
  const jobs = [];
  const listeners = new Set();
  let running = false;
  let offline = false;

  // a job counts as pending until its request has finished
  const status = () => ({ pending: jobs.length, offline });
  const emit = () => listeners.forEach((fn) => fn(status()));

  const settle = (callback, value) => {
    try {
      callback?.(value);
    } catch (err) {
      console.error(err); // a broken callback mustn't stall the jobs behind it
    }
  };

  async function drain() {
    if (running) return;
    running = true;
    while (jobs.length) {
      const job = jobs[0];
      for (let attempt = 0; ; attempt++) {
        try {
          const result = await job.run();
          offline = false;
          jobs.shift();
          emit();
          settle(job.onSuccess, result);
          break;
        } catch (err) {
          if (err?.status === 0) {
            offline = true;
            emit();
            await delay(retryDelays[Math.min(attempt, retryDelays.length - 1)]);
            continue;
          }
          offline = false;
          jobs.shift();
          emit();
          settle(job.onError, err);
          break;
        }
      }
    }
    running = false;
  }

  return {
    push(job) {
      jobs.push(job);
      emit();
      drain().catch((err) => {
        running = false; // don't leave the queue stuck if draining failed
        console.error(err);
      });
    },
    status,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
