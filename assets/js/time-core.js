/**
 * 寝室锁门倒计时 · 时间计算核心
 *
 * 所有计算只依赖 UTC 时间戳，并将北京时间固定为 UTC+8。
 * 不依赖浏览器所在时区，也不依赖运行环境的本地时区。
 */
(function attachDormTime(root, factory) {
  'use strict';

  const api = factory();

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }

  root.DormTime = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createDormTime() {
  'use strict';

  const MINUTE_MS = 60 * 1000;
  const HOUR_MS = 60 * MINUTE_MS;
  const DAY_MS = 24 * HOUR_MS;
  const BEIJING_OFFSET_MS = 8 * HOUR_MS;
  const URGENT_WINDOW_MS = 10 * MINUTE_MS;
  const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function assertLockParts(hour, minute) {
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
      throw new RangeError('hour must be an integer from 0 to 23');
    }
    if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
      throw new RangeError('minute must be an integer from 0 to 59');
    }
  }

  function formatLockTime(hour, minute) {
    assertLockParts(hour, minute);
    return `${pad2(hour)}:${pad2(minute)}`;
  }

  function parseLockTime(value) {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value ?? '').trim());
    if (!match) return null;

    const hour = Number(match[1]);
    const minute = Number(match[2]);
    return { hour, minute, text: formatLockTime(hour, minute) };
  }

  /**
   * 把 UTC 时间戳转换为北京时间的各个日历字段。
   */
  function beijingParts(epochMs) {
    const date = new Date(Number(epochMs) + BEIJING_OFFSET_MS);
    return {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      hour: date.getUTCHours(),
      minute: date.getUTCMinutes(),
      second: date.getUTCSeconds(),
      millisecond: date.getUTCMilliseconds(),
      weekday: date.getUTCDay(),
    };
  }

  function pad4(value) {
    return String(value).padStart(4, '0');
  }

  function beijingDateKey(epochMs) {
    const parts = beijingParts(epochMs);
    return `${pad4(parts.year)}-${pad2(parts.month)}-${pad2(parts.day)}`;
  }

  function beijingDateLabel(epochMs) {
    const parts = beijingParts(epochMs);
    return {
      date: `${pad4(parts.year)}.${pad2(parts.month)}.${pad2(parts.day)}`,
      weekday: WEEKDAYS[parts.weekday],
      time: `${pad2(parts.hour)}:${pad2(parts.minute)}:${pad2(parts.second)}`,
    };
  }

  /**
   * 找出严格晚于 nowMs 的下一次北京时间 HH:MM。
   *
   * 每天循环；如果今天的 HH:MM 已经到点或已经过去，就落到明天同一时刻。
   * 因为北京时间没有夏令时，可以直接用 UTC+8 的固定偏移构造时间戳。
   */
  function nextDeadline(nowMs, hour, minute) {
    assertLockParts(hour, minute);
    const now = Number(nowMs);
    if (!Number.isFinite(now)) throw new TypeError('nowMs must be a finite number');

    const parts = beijingParts(now);
    let target = Date.UTC(parts.year, parts.month - 1, parts.day, hour, minute, 0, 0) - BEIJING_OFFSET_MS;

    if (target <= now) target += DAY_MS;
    return target;
  }

  function formatRemaining(remainingMs) {
    const numeric = Number(remainingMs);
    const whole = Number.isFinite(numeric) ? Math.floor(numeric) : 0;
    const clamped = Math.min(DAY_MS - 1, Math.max(0, whole));
    const hours = Math.floor(clamped / HOUR_MS);
    const minutes = Math.floor((clamped % HOUR_MS) / MINUTE_MS);
    const seconds = Math.floor((clamped % MINUTE_MS) / 1000);
    const milliseconds = clamped % 1000;

    return {
      hours: pad2(hours),
      minutes: pad2(minutes),
      seconds: pad2(seconds),
      milliseconds: String(milliseconds).padStart(3, '0'),
    };
  }

  function classifyRemaining(remainingMs) {
    const numeric = Number(remainingMs);
    if (!Number.isFinite(numeric) || numeric <= 0) return 'ended';
    if (numeric <= URGENT_WINDOW_MS) return 'urgent';
    return 'calm';
  }

  function relativeDayLabel(nowMs, targetMs) {
    return beijingDateKey(nowMs) === beijingDateKey(targetMs) ? '今天' : '明天';
  }

  /**
   * 给“试一下”按钮使用：取 60–120 秒后的北京时间整分钟。
   * 这样点击后一定会立刻进入“最后十分钟”红色状态，而且不会刚好只剩 0 秒。
   */
  function nextTestTime(nowMs) {
    const now = Number(nowMs);
    if (!Number.isFinite(now)) throw new TypeError('nowMs must be a finite number');
    const target = Math.ceil((now + MINUTE_MS) / MINUTE_MS) * MINUTE_MS;
    const parts = beijingParts(target);
    return { hour: parts.hour, minute: parts.minute, text: formatLockTime(parts.hour, parts.minute) };
  }

  return Object.freeze({
    MINUTE_MS,
    HOUR_MS,
    DAY_MS,
    BEIJING_OFFSET_MS,
    URGENT_WINDOW_MS,
    formatLockTime,
    parseLockTime,
    beijingParts,
    beijingDateKey,
    beijingDateLabel,
    nextDeadline,
    formatRemaining,
    classifyRemaining,
    relativeDayLabel,
    nextTestTime,
  });
});
