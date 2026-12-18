(function initDormCountdown() {
  'use strict';

  const DormTime = window.DormTime;
  if (!DormTime) return;

  const DEFAULT_LOCK_TIME = '23:30';
  const STORAGE_KEY = 'dorm-lock-countdown:lock-time:v1';
  const FEEDBACK_RESET_MS = 2400;

  const byId = (id) => document.getElementById(id);

  const ui = {
    body: document.body,
    beijingClock: byId('beijingClock'),
    beijingDate: byId('beijingDate'),
    footerYear: byId('footerYear'),
    countdownStage: byId('countdownStage'),
    countdownView: byId('countdownView'),
    endedView: byId('endedView'),
    timerBoard: byId('timerBoard'),
    timerHours: byId('timerHours'),
    timerMinutes: byId('timerMinutes'),
    timerSeconds: byId('timerSeconds'),
    timerMilliseconds: byId('timerMilliseconds'),
    curfewDial: byId('curfewDial'),
    dialKicker: byId('dialKicker'),
    dialTime: byId('dialTime'),
    statusLabel: byId('statusLabel'),
    deadlineWhen: byId('deadlineWhen'),
    endedTime: byId('endedTime'),
    restartBtn: byId('restartBtn'),
    lockHour: byId('lockHour'),
    lockMinute: byId('lockMinute'),
    presetButtons: Array.from(document.querySelectorAll('.preset-btn')),
    testBtn: byId('testBtn'),
    shareBtn: byId('shareBtn'),
    shareLabel: byId('shareLabel'),
    phaseAnnouncer: byId('phaseAnnouncer'),
  };

  const state = {
    hour: 23,
    minute: 30,
    lockText: DEFAULT_LOCK_TIME,
    targetMs: 0,
    phase: '',
    rafId: null,
    lastCopyKey: '',
    lastAriaSecond: null,
    shareResetTimer: null,
    announceTimer: null,
  };

  function setText(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }

  function announce(message) {
    window.clearTimeout(state.announceTimer);
    ui.phaseAnnouncer.textContent = '';
    state.announceTimer = window.setTimeout(function deliverAnnouncement() {
      ui.phaseAnnouncer.textContent = message;
    }, 30);
  }

  function populateSelects() {
    for (let hour = 0; hour < 24; hour += 1) {
      const option = document.createElement('option');
      option.value = String(hour);
      option.textContent = String(hour).padStart(2, '0');
      ui.lockHour.appendChild(option);
    }

    for (let minute = 0; minute < 60; minute += 1) {
      const option = document.createElement('option');
      option.value = String(minute);
      option.textContent = String(minute).padStart(2, '0');
      ui.lockMinute.appendChild(option);
    }
  }

  function readStoredTime() {
    try {
      return window.localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      return null;
    }
  }

  function storeTime(timeText) {
    try {
      window.localStorage.setItem(STORAGE_KEY, timeText);
    } catch (error) {
      /* 无痕模式或禁用了存储时，页面仍可正常使用。 */
    }
  }

  function readInitialTime() {
    let queryTime = null;
    try {
      queryTime = new URLSearchParams(window.location.search).get('time');
    } catch (error) {
      queryTime = null;
    }

    const parsedQuery = DormTime.parseLockTime(queryTime);
    if (parsedQuery) return parsedQuery.text;

    const parsedStored = DormTime.parseLockTime(readStoredTime());
    if (parsedStored) return parsedStored.text;

    return DEFAULT_LOCK_TIME;
  }

  function buildUrlWithTime(timeText) {
    const url = new URL(window.location.href);
    url.searchParams.set('time', timeText);
    return url;
  }

  function syncUrl(timeText) {
    try {
      const url = buildUrlWithTime(timeText);
      window.history.replaceState(window.history.state, '', url.toString());
    } catch (error) {
      /* file:// 等环境不支持修改地址时忽略即可。 */
    }
  }

  function updatePresetState() {
    ui.presetButtons.forEach(function markPreset(button) {
      const active = button.dataset.time === state.lockText;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function updateClock(now) {
    const info = DormTime.beijingDateLabel(now);
    setText(ui.beijingClock, info.time);

    const dateTime = new Date(now).toISOString();
    if (ui.beijingClock.dateTime !== dateTime) ui.beijingClock.dateTime = dateTime;

    setText(ui.beijingDate, `${info.date} · ${info.weekday}`);
    setText(ui.footerYear, info.date.slice(0, 4));
  }

  function refreshStatusCopy(now) {
    const phase = state.phase;
    const dayLabel = DormTime.relativeDayLabel(now, state.targetMs);
    const lockText = state.lockText;
    const key = `${phase}|${lockText}|${dayLabel}`;
    if (key === state.lastCopyKey) return;
    state.lastCopyKey = key;

    if (phase === 'ended') {
      setText(ui.statusLabel, '门已上锁');
      setText(ui.deadlineWhen, `${lockText} 已锁门 · 北京时间`);
      setText(ui.dialKicker, '门已上锁');
      ui.curfewDial.setAttribute('aria-label', `门已上锁，锁门时间 ${lockText}，北京时间`);
      return;
    }

    if (phase === 'urgent') {
      setText(ui.statusLabel, '最后十分钟');
      setText(ui.deadlineWhen, `${dayLabel} ${lockText} 锁门 · 北京时间`);
      setText(ui.dialKicker, '最后十分钟');
      ui.curfewDial.setAttribute('aria-label', `最后十分钟，锁门时间 ${lockText}，北京时间`);
      return;
    }

    setText(ui.statusLabel, '下一次锁门');
    setText(ui.deadlineWhen, `${dayLabel} ${lockText} 锁门 · 北京时间`);
    setText(ui.dialKicker, '每日锁门');
    ui.curfewDial.setAttribute('aria-label', `每日锁门时间 ${lockText}，北京时间`);
  }

  function setPhase(phase, options) {
    const settings = options || {};
    const previous = state.phase;
    state.phase = phase;
    ui.body.dataset.phase = phase;
    ui.countdownView.hidden = phase === 'ended';
    ui.endedView.hidden = phase !== 'ended';
    state.lastCopyKey = '';
    refreshStatusCopy(Date.now());

    if (!settings.announce || previous === phase) return;
    if (phase === 'urgent') {
      announce('最后十分钟，请曾昭羲同学立即回寝。');
    } else if (phase === 'ended') {
      announce('时间到。曾昭羲你别回来了。');
    }
  }

  function renderRemaining(remainingMs, now) {
    const formatted = DormTime.formatRemaining(remainingMs);
    setText(ui.timerHours, formatted.hours);
    setText(ui.timerMinutes, formatted.minutes);
    setText(ui.timerSeconds, formatted.seconds);
    setText(ui.timerMilliseconds, formatted.milliseconds);

    const ariaSecond = Math.floor(remainingMs / 1000);
    if (ariaSecond !== state.lastAriaSecond) {
      state.lastAriaSecond = ariaSecond;
      const spoken = [
        `${Number(formatted.hours)} 小时`,
        `${Number(formatted.minutes)} 分钟`,
        `${Number(formatted.seconds)} 秒`,
        `${Number(formatted.milliseconds)} 毫秒`,
      ].join(' ');
      ui.timerBoard.setAttribute('aria-label', `距离锁门还有 ${spoken}`);
    }

    refreshStatusCopy(now);
  }

  function requestNextFrame() {
    if (state.rafId !== null || state.phase === 'ended') return;
    state.rafId = window.requestAnimationFrame(runFrame);
  }

  function runFrame() {
    state.rafId = null;
    tick();
  }

  function tick() {
    const now = Date.now();
    updateClock(now);

    if (state.phase === 'ended') return;

    const remaining = state.targetMs - now;
    const nextPhase = DormTime.classifyRemaining(remaining);

    if (nextPhase === 'ended') {
      setPhase('ended', { announce: true });
      return;
    }

    if (nextPhase !== state.phase) {
      setPhase(nextPhase, { announce: true });
    }

    renderRemaining(remaining, now);
    requestNextFrame();
  }

  function cancelScheduledFrame() {
    if (state.rafId !== null) {
      window.cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
  }

  /**
   * 应用新的锁门时间。所有入口（下拉框、快捷时间、测试、重新计时）都走这里。
   */
  function applyLockTime(timeText, options) {
    const settings = options || {};
    const parsed = DormTime.parseLockTime(timeText);
    if (!parsed) return false;

    cancelScheduledFrame();

    const now = Date.now();
    state.hour = parsed.hour;
    state.minute = parsed.minute;
    state.lockText = parsed.text;
    state.targetMs = DormTime.nextDeadline(now, parsed.hour, parsed.minute);
    state.phase = '';
    state.lastAriaSecond = null;
    state.lastCopyKey = '';

    ui.lockHour.value = String(parsed.hour);
    ui.lockMinute.value = String(parsed.minute);
    ui.dialTime.textContent = parsed.text;
    ui.endedTime.textContent = parsed.text;
    updatePresetState();
    storeTime(parsed.text);
    if (!settings.skipUrl) syncUrl(parsed.text);

    updateClock(now);
    const nextPhase = DormTime.classifyRemaining(state.targetMs - now);
    setPhase(nextPhase, { announce: false });
    renderRemaining(state.targetMs - now, now);

    if (settings.announce) {
      if (nextPhase === 'urgent') {
        announce(`锁门时间已设为 ${parsed.text}（北京时间），现在已进入最后十分钟。`);
      } else if (settings.reason === 'restart') {
        const dayLabel = DormTime.relativeDayLabel(now, state.targetMs);
        announce(`倒计时已重新开始。下一次锁门是${dayLabel} ${parsed.text}（北京时间）。`);
      } else {
        announce(`锁门时间已设为 ${parsed.text}（北京时间）。`);
      }
    }

    requestNextFrame();
    return true;
  }

  function handleSelectChange() {
    const hour = Number(ui.lockHour.value);
    const minute = Number(ui.lockMinute.value);
    if (!Number.isInteger(hour) || !Number.isInteger(minute)) return;
    try {
      applyLockTime(DormTime.formatLockTime(hour, minute), { announce: true });
    } catch (error) {
      /* 选项都是页面生成的合法值，此处只防御异常 DOM 状态。 */
    }
  }

  function handleTestClick() {
    const testTime = DormTime.nextTestTime(Date.now());
    applyLockTime(testTime.text, { announce: false });
    announce(`已设为约 1 分钟后锁门（北京时间 ${testTime.text}），现在已进入最后十分钟。`);
  }

  function handleRestartClick() {
    applyLockTime(state.lockText, { announce: true, reason: 'restart' });
  }

  function legacyCopy(text) {
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.setAttribute('aria-hidden', 'true');
    helper.style.position = 'fixed';
    helper.style.top = '0';
    helper.style.left = '-9999px';
    helper.style.opacity = '0';
    document.body.appendChild(helper);
    helper.focus();
    helper.select();

    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch (error) {
      copied = false;
    }

    helper.remove();
    return copied;
  }

  function resetShareButton() {
    window.clearTimeout(state.shareResetTimer);
    state.shareResetTimer = null;
    ui.shareLabel.textContent = '复制分享链接';
    ui.shareBtn.classList.remove('is-success');
  }

  function showShareFeedback(ok) {
    window.clearTimeout(state.shareResetTimer);
    ui.shareLabel.textContent = ok ? '链接已复制 ✓' : '请复制地址栏链接';
    ui.shareBtn.classList.toggle('is-success', ok);
    state.shareResetTimer = window.setTimeout(resetShareButton, FEEDBACK_RESET_MS);
  }

  async function handleShareClick() {
    resetShareButton();
    let shareUrl;
    try {
      shareUrl = buildUrlWithTime(state.lockText).toString();
    } catch (error) {
      showShareFeedback(false);
      announce('无法生成分享链接，请手动复制地址栏中的链接。');
      return;
    }

    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareUrl);
        copied = true;
      }
    } catch (error) {
      copied = false;
    }

    if (!copied) copied = legacyCopy(shareUrl);

    showShareFeedback(copied);
    announce(copied ? '分享链接已复制。' : '复制失败，请手动复制地址栏中的链接。');
  }

  function bindEvents() {
    ui.lockHour.addEventListener('change', handleSelectChange);
    ui.lockMinute.addEventListener('change', handleSelectChange);

    ui.presetButtons.forEach(function bindPreset(button) {
      button.addEventListener('click', function handlePresetClick() {
        applyLockTime(button.dataset.time, { announce: true });
      });
    });

    ui.testBtn.addEventListener('click', handleTestClick);
    ui.shareBtn.addEventListener('click', handleShareClick);
    ui.restartBtn.addEventListener('click', handleRestartClick);

    document.addEventListener('visibilitychange', function handleVisibilityChange() {
      if (document.hidden) return;
      updateClock(Date.now());
      if (state.phase === 'ended') return;
      cancelScheduledFrame();
      tick();
    });
  }

  function start() {
    populateSelects();
    bindEvents();
    applyLockTime(readInitialTime(), { announce: false, skipUrl: false });

    window.setInterval(function keepClockAlive() {
      updateClock(Date.now());
    }, 200);
  }

  start();
})();
