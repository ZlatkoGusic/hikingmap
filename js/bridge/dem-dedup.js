// ViaPeak — Reference-counted AbortSignal-safe in-flight request deduplicator (Level 0, zero internal imports)
// Ensures aborting one consumer never cancels a shared network fetch while another consumer still awaits the same tile.

export function extractAbortSignal(abortOrSignal) {
  if (!abortOrSignal) return undefined;
  if (typeof abortOrSignal === 'object') {
    if ('aborted' in abortOrSignal) return abortOrSignal;
    if (abortOrSignal.signal && 'aborted' in abortOrSignal.signal) return abortOrSignal.signal;
  }
  return undefined;
}

export function makeAbortError(message = 'Request aborted') {
  if (typeof DOMException === 'function') return new DOMException(message, 'AbortError');
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

export function createRefCountedAbortDeduper() {
  const inFlight = new Map();

  function run(key, abortOrSignal, fn) {
    const sig = extractAbortSignal(abortOrSignal);
    if (sig && sig.aborted) {
      return Promise.reject(makeAbortError());
    }

    let entry = inFlight.get(key);
    if (!entry) {
      const ctrl = new AbortController();
      const created = { ctrl, refs: 0, settled: false, promise: null };
      inFlight.set(key, created);
      let basePromise;
      try {
        basePromise = Promise.resolve(fn(ctrl.signal));
      } catch (err) {
        basePromise = Promise.reject(err);
      }
      created.promise = basePromise.finally(() => {
        created.settled = true;
        if (inFlight.get(key) === created) inFlight.delete(key);
      });
      // Prevent unhandled rejection when all callers abort and ctrl.abort() rejects fn
      created.promise.catch(() => {});
      entry = created;
    }

    entry.refs++;

    return new Promise((resolve, reject) => {
      let done = false;

      const releaseRef = (shouldAbortIfZero) => {
        if (done) return false;
        done = true;
        if (sig && onAbort && typeof sig.removeEventListener === 'function') {
          try { sig.removeEventListener('abort', onAbort); } catch (e) {}
        }
        entry.refs = Math.max(0, entry.refs - 1);
        if (shouldAbortIfZero && entry.refs === 0 && !entry.settled) {
          if (inFlight.get(key) === entry) inFlight.delete(key);
          try { entry.ctrl.abort(); } catch (e) {}
        }
        return true;
      };

      const onAbort = () => {
        if (!releaseRef(true)) return;
        reject(makeAbortError());
      };

      if (sig && typeof sig.addEventListener === 'function') {
        sig.addEventListener('abort', onAbort, { once: true });
      }

      entry.promise.then(
        (val) => {
          if (!releaseRef(false)) return;
          resolve(val);
        },
        (err) => {
          if (!releaseRef(false)) return;
          reject(err);
        }
      );
    });
  }

  return {
    run,
    size: () => inFlight.size,
    clear: () => {
      for (const entry of inFlight.values()) {
        try { entry.ctrl.abort(); } catch (e) {}
      }
      inFlight.clear();
    }
  };
}
