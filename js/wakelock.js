/*
 * wakelock.js
 * -----------
 * Keeps the screen on while you drive (Screen Wake Lock API). Without it
 * the phone turns the screen off after its normal timeout, and a web app
 * with the screen off stops receiving GPS.
 *
 * The browser drops the lock whenever the app is hidden (you switch apps,
 * take a call). wanted(true) remembers that we want it, and it is taken
 * again automatically when the app becomes visible.
 */

import { log } from './utils.js';

export class WakeLock {
  constructor() {
    this.sentinel = null;
    this.pending = false;
    this.want = false;
    this.refusedAt = 0;
    this.supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.refusedAt = 0; // coming back is a good moment to try again
        if (document.visibilityState === 'visible' && this.want) this.acquire();
      });
    }
  }

  get active() {
    return !!this.sentinel && !this.sentinel.released;
  }

  /** true: keep the screen on (when possible). false: let it sleep normally. */
  wanted(want) {
    this.want = want;
    if (want) this.acquire();
    else this.release();
  }

  async acquire() {
    if (!this.supported || this.active || this.pending || document.visibilityState !== 'visible') return;
    // After a refusal, wait 30 s before asking again.
    if (this.refusedAt && Date.now() - this.refusedAt < 30000) return;
    this.pending = true;
    try {
      this.sentinel = await navigator.wakeLock.request('screen');
      this.sentinel.addEventListener('release', () => {
        this.sentinel = null;
      });
      // wanted(false) may have been called while we were waiting.
      if (!this.want) this.release();
    } catch (err) {
      // Battery saver or a missing user gesture can refuse it; we try again later.
      this.refusedAt = Date.now();
      log.warn('wake lock refused', err && err.name);
    } finally {
      this.pending = false;
    }
  }

  async release() {
    const s = this.sentinel;
    this.sentinel = null;
    if (s && !s.released) {
      try {
        await s.release();
      } catch {
        /* already released */
      }
    }
  }
}
