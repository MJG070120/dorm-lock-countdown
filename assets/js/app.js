(function initDormCountdown() {
  'use strict';

  const DormTime = window.DormTime;
  if (!DormTime) return;

  const DEFAULT_LOCK_TIME = '23:30';
  const ADMIN_TOKEN_KEY = 'dorm-lock-countdown:admin-token:v1';
  const SYNC_INTERVAL_MS = 30 * 1000;
  const SITE = Object.freeze({
    owner: 'MJG070120',
    repo: 'dorm-lock-countdown',
    branch: 'main',
    configPath: 'config.json',
    rawConfigUrl: 'https://raw.githubusercontent.com/MJG070120/dorm-lock-countdown/main/config.json',
  });

  const byId = (id) => document.getElementById(id);

  const ui = {
    body: document.body,
    beijingClock: byId('beijingClock'),
    beijingDate: byId('beijingDate'),
    footerYear: byId('footerYear'),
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
    viewerPanel: byId('viewerPanel'),
    viewerTime: byId('viewerTime'),
    adminPanel: byId('adminPanel'),
    adminHint: byId('adminHint'),
    lockHour: byId('lockHour'),
    lockMinute: byId('lockMinute'),
    presetButtons: Array.from(document.querySelectorAll('.preset-btn')),
    testBtn: byId('testBtn'),
    logoutBtn: byId('logoutBtn'),
    saveBtn: byId('saveBtn'),
    adminEntryBtn: byId('adminEntryBtn'),
    adminDialog: byId('adminDialog'),
    adminLoginForm: byId('adminLoginForm'),
    adminDialogClose: byId('adminDialogClose'),
    adminLoginCancel: byId('adminLoginCancel'),
    adminToken: byId('adminToken'),
    adminLoginMessage: byId('adminLoginMessage'),
    adminLoginSubmit: byId('adminLoginSubmit'),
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
    announceTimer: null,
    config: { lockTime: DEFAULT_LOCK_TIME, updatedAt: null, updatedBy: null },
    adminToken: null,
    admin: false,
    saving: false,
    loggingIn: false,
    syncInFlight: false,
    formDirty: false,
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

  function readAdminToken() {
    try {
      return window.sessionStorage.getItem(ADMIN_TOKEN_KEY);
    } catch (error) {
      return null;
    }
  }

  function storeAdminToken(token) {
    try {
      window.sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
    } catch (error) {
      /* 禁用存储时仍可在本次页面会话中管理，刷新后需要重新验证。 */
    }
  }

  function clearAdminToken() {
    try {
      window.sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    } catch (error) {
      /* 忽略存储不可用。 */
    }
  }

  function normalizeConfig(data) {
    if (!data || typeof data !== 'object') return null;
    const parsed = DormTime.parseLockTime(data.lockTime);
    if (!parsed) return null;
    return {
      lockTime: parsed.text,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
      updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : null,
    };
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
   * 应用已经保存的共享配置。普通访客只能通过这个入口收到新时间；
   * 页面没有让访客直接修改倒计时或写入配置的入口。
   */
  function applyConfig(rawConfig, options) {
    const settings = options || {};
    const config = normalizeConfig(rawConfig);
    if (!config) return false;

    const previousLockText = state.lockText;
    const isFirstRender = state.phase === '';
    const changed = isFirstRender || config.lockTime !== state.lockText;
    state.config = config;
    setText(ui.viewerTime, config.lockTime);

    if (!changed) return false;

    cancelScheduledFrame();

    const parsed = DormTime.parseLockTime(config.lockTime);
    const now = Date.now();
    state.hour = parsed.hour;
    state.minute = parsed.minute;
    state.lockText = parsed.text;
    state.targetMs = DormTime.nextDeadline(now, parsed.hour, parsed.minute);
    state.phase = '';
    state.lastAriaSecond = null;
    state.lastCopyKey = '';

    ui.dialTime.textContent = parsed.text;
    ui.endedTime.textContent = parsed.text;
    updateClock(now);

    const nextPhase = DormTime.classifyRemaining(state.targetMs - now);
    setPhase(nextPhase, { announce: false });
    renderRemaining(state.targetMs - now, now);
    requestNextFrame();

    if (settings.announce && previousLockText !== parsed.text) {
      announce(`管理员已将锁门时间更新为 ${parsed.text}（北京时间）。`);
    }
    return true;
  }

  function rearmCountdown(options) {
    const settings = options || {};
    cancelScheduledFrame();

    const now = Date.now();
    state.targetMs = DormTime.nextDeadline(now, state.hour, state.minute);
    state.phase = '';
    state.lastAriaSecond = null;
    state.lastCopyKey = '';

    const nextPhase = DormTime.classifyRemaining(state.targetMs - now);
    setPhase(nextPhase, { announce: false });
    renderRemaining(state.targetMs - now, now);
    requestNextFrame();

    if (settings.announce) announce('倒计时已重新开始。');
  }

  /* ---------- 管理员界面与草稿状态 ---------- */

  function readDraftText() {
    const hour = Number(ui.lockHour.value);
    const minute = Number(ui.lockMinute.value);
    if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
    try {
      return DormTime.formatLockTime(hour, minute);
    } catch (error) {
      return null;
    }
  }

  function setAdminHint(text, tone) {
    setText(ui.adminHint, text);
    ui.adminHint.classList.remove('is-pending', 'is-success', 'is-error');
    if (tone) ui.adminHint.classList.add(`is-${tone}`);
  }

  function updatePresetState() {
    const draft = readDraftText() || state.lockText;
    ui.presetButtons.forEach(function markPreset(button) {
      const active = button.dataset.time === draft;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function syncAdminControls() {
    const draft = readDraftText();
    const dirty = Boolean(draft && draft !== state.lockText);
    state.formDirty = dirty;

    ui.lockHour.disabled = state.saving;
    ui.lockMinute.disabled = state.saving;
    ui.presetButtons.forEach(function markDisabled(button) {
      button.disabled = state.saving;
    });
    ui.testBtn.disabled = state.saving;
    ui.logoutBtn.disabled = state.saving;
    ui.saveBtn.disabled = state.saving || !dirty;
    ui.saveBtn.textContent = state.saving ? '正在保存…' : '保存并同步';
    updatePresetState();
  }

  function updateDraftDirty() {
    syncAdminControls();
    if (!state.admin || state.saving) return;
    updatePresetState();

    const draft = readDraftText();
    const dirty = Boolean(draft && draft !== state.lockText);
    if (dirty) {
      setAdminHint(`待保存：${draft} · 保存后才会同步给所有访客`, 'pending');
    } else {
      setAdminHint('保存后会同步给所有访客');
    }
  }

  function syncAdminDraftFromConfig() {
    state.saving = false;
    ui.lockHour.value = String(state.hour);
    ui.lockMinute.value = String(state.minute);
    state.formDirty = false;
    syncAdminControls();
    if (state.admin) setAdminHint('保存后会同步给所有访客');
  }

  function enterAdminMode(token, config, configSha) {
    state.adminToken = token;
    state.admin = true;
    state.saving = false;
    state.configSha = configSha;

    ui.viewerPanel.hidden = true;
    ui.adminPanel.hidden = false;
    ui.adminEntryBtn.hidden = true;

    if (config) applyConfig(config, { announce: false });
    syncAdminDraftFromConfig();
    updatePresetState();
  }

  function exitAdminMode(options) {
    const settings = options || {};
    state.admin = false;
    state.adminToken = null;
    state.configSha = null;
    state.saving = false;
    state.formDirty = false;
    clearAdminToken();

    ui.adminToken.value = '';
    ui.adminPanel.hidden = true;
    ui.viewerPanel.hidden = false;
    ui.adminEntryBtn.hidden = false;
    syncAdminDraftFromConfig();

    if (!settings.silent) {
      announce('已退出管理员设置，页面回到只读模式。');
      ui.adminEntryBtn.focus();
    }

    syncSharedConfig({ announce: false });
  }

  /* ---------- GitHub API ---------- */

  async function fetchWithTimeout(url, options, timeoutMs) {
    const controller = new AbortController();
    const timer = window.setTimeout(function abortRequest() {
      controller.abort();
    }, timeoutMs || 8000);

    try {
      return await window.fetch(url, { ...options, signal: controller.signal });
    } finally {
      window.clearTimeout(timer);
    }
  }

  async function fetchConfigFromUrl(url) {
    let response;
    try {
      response = await fetchWithTimeout(
        url,
        { method: 'GET', cache: 'no-store', headers: { Accept: 'application/json' } },
        6500,
      );
    } catch (error) {
      throw new Error('config_network');
    }

    if (!response.ok) throw new Error(`config_http_${response.status}`);

    let data;
    try {
      data = await response.json();
    } catch (error) {
      throw new Error('config_json');
    }

    const config = normalizeConfig(data);
    if (!config) throw new Error('config_invalid');
    return config;
  }

  /**
   * 访客首次打开页面时直接读取 GitHub Contents API。
   * Pages 的 config.json 带 max-age=600，且管理员保存后还要等 Pages 重新构建；
   * API 读取的是 main 分支最新提交，不用等构建，访客不用刷新就能拿到新时间。
   */
  async function fetchPublicConfigFromApi() {
    const endpoint = `/repos/${SITE.owner}/${SITE.repo}/contents/${SITE.configPath}?ref=${encodeURIComponent(SITE.branch)}`;
    const url = `https://api.github.com${endpoint}${endpoint.includes('?') ? '&' : '?'}cb=${Date.now()}`;
    let response;
    try {
      response = await fetchWithTimeout(
        url,
        {
          method: 'GET',
          cache: 'no-store',
          headers: {
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
          },
        },
        5000,
      );
    } catch (error) {
      throw new Error('config_api_network');
    }
    if (!response.ok) throw new Error(`config_api_http_${response.status}`);

    let data;
    try {
      data = await response.json();
    } catch (error) {
      throw new Error('config_api_json');
    }
    const config = configFromContents(data);
    if (!config) throw new Error('config_api_invalid');
    return config;
  }

  async function syncSharedConfig(options) {
    const settings = options || {};
    if (state.syncInFlight || state.admin) return false;

    state.syncInFlight = true;
    let config = null;

    try {
      const cacheBust = Date.now();

      if (settings.preferApi) {
        const [apiResult, pagesResult] = await Promise.allSettled([
          fetchPublicConfigFromApi(),
          fetchConfigFromUrl(`./${SITE.configPath}?cb=${cacheBust}`),
        ]);
        if (apiResult.status === 'fulfilled') {
          config = apiResult.value;
        } else if (pagesResult.status === 'fulfilled') {
          config = pagesResult.value;
        }
      } else {
        try {
          config = await fetchConfigFromUrl(`./${SITE.configPath}?cb=${cacheBust}`);
        } catch (error) {
          config = null;
        }
      }

      if (!config) {
        try {
          config = await fetchConfigFromUrl(`${SITE.rawConfigUrl}?cb=${cacheBust}`);
        } catch (error) {
          config = null;
        }
      }

      if (!config) return false;
      if (state.admin) return false;

      const changed = config.lockTime !== state.lockText;
      applyConfig(config, {
        announce: settings.announce === true && changed && state.phase !== '',
      });
      return changed;
    } finally {
      state.syncInFlight = false;
    }
  }

  async function githubRequest(endpoint, options, token) {
    const settings = options || {};
    const headers = {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (settings.body) headers['Content-Type'] = 'application/json';

    let response;
    try {
      response = await fetchWithTimeout(
        `https://api.github.com${endpoint}`,
        {
          method: settings.method || 'GET',
          headers,
          body: settings.body,
          cache: 'no-store',
        },
        14000,
      );
    } catch (error) {
      return { ok: false, status: 0, data: null, network: true };
    }

    let data = null;
    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }

    return { ok: response.ok, status: response.status, data, network: false };
  }

  function apiFailureMessage(result) {
    if (!result || result.network || result.status === 0) {
      return '无法连接 GitHub，请检查网络后重试。';
    }
    if (result.status === 401) {
      return '令牌无效或已过期，请重新检查后再试。';
    }
    if (result.status === 403) {
      return '令牌被 GitHub 拒绝（403）。请确认它属于你的账号，并拥有本仓库 Contents 的读写权限；也可能是操作过于频繁，请稍后重试。';
    }
    if (result.status === 404) {
      return '找不到仓库或令牌无权访问。请确认令牌已授权给 MJG070120/dorm-lock-countdown。';
    }
    return `请求失败（GitHub 返回 ${result.status}），请稍后重试。`;
  }

  function decodeBase64Utf8(encoded) {
    const binary = window.atob(String(encoded).replace(/\s/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return new TextDecoder().decode(bytes);
  }

  function encodeBase64Utf8(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (let index = 0; index < bytes.length; index += 1) {
      binary += String.fromCharCode(bytes[index]);
    }
    return window.btoa(binary);
  }

  function configFromContents(data) {
    if (!data || typeof data.content !== 'string') return null;
    try {
      const parsed = JSON.parse(decodeBase64Utf8(data.content));
      return normalizeConfig(parsed);
    } catch (error) {
      return null;
    }
  }

  async function fetchLatestConfigWithToken(token) {
    const endpoint = `/repos/${SITE.owner}/${SITE.repo}/contents/${SITE.configPath}?ref=${encodeURIComponent(SITE.branch)}`;
    const result = await githubRequest(endpoint, { method: 'GET' }, token);
    if (!result.ok) {
      if (result.status === 404) {
        return {
          ok: false,
          result,
          message: '仓库里缺少 config.json，或令牌没有 Contents 读取权限。请确认 config.json 已发布且令牌具有 Contents: Read and write 权限。',
        };
      }
      return { ok: false, result };
    }

    const config = configFromContents(result.data);
    if (!config) {
      return {
        ok: false,
        result: { status: result.status, network: false },
        message: '仓库里的 config.json 格式不正确，暂时无法进入管理。',
      };
    }

    return { ok: true, config, sha: result.data.sha };
  }

  async function authenticateAdmin(rawToken) {
    const token = String(rawToken || '').trim();
    if (!token) return { ok: false, message: '请先输入 GitHub 管理员令牌。' };
    if (/\s/.test(token)) return { ok: false, message: '令牌中不应包含空格或换行，请重新复制。' };

    const repoResult = await githubRequest(`/repos/${SITE.owner}/${SITE.repo}`, { method: 'GET' }, token);
    if (!repoResult.ok) {
      return { ok: false, message: apiFailureMessage(repoResult) };
    }

    const permissions = repoResult.data && repoResult.data.permissions;
    if (!permissions || permissions.push !== true) {
      return {
        ok: false,
        message: '这个令牌没有本仓库的写入权限。请使用仅限本仓库、Contents 权限为 Read and write 的管理员令牌。',
      };
    }

    const latest = await fetchLatestConfigWithToken(token);
    if (!latest.ok) {
      return { ok: false, message: latest.message || apiFailureMessage(latest.result) };
    }

    return { ok: true, config: latest.config, sha: latest.sha };
  }

  /* ---------- 管理员验证窗口 ---------- */

  function hideLoginMessage() {
    ui.adminLoginMessage.hidden = true;
    ui.adminLoginMessage.textContent = '';
  }

  function showLoginMessage(message) {
    ui.adminLoginMessage.textContent = message;
    ui.adminLoginMessage.hidden = false;
  }

  function setLoginBusy(busy) {
    state.loggingIn = busy;
    ui.adminToken.disabled = busy;
    ui.adminLoginSubmit.disabled = busy;
    ui.adminLoginCancel.disabled = busy;
    ui.adminDialogClose.disabled = busy;
    ui.adminLoginSubmit.textContent = busy ? '正在验证…' : '验证并进入管理';
  }

  function resetAdminDialog() {
    if (state.loggingIn) return;
    ui.adminToken.value = '';
    hideLoginMessage();
    setLoginBusy(false);
  }

  function openAdminDialog() {
    if (state.admin) return;
    resetAdminDialog();
    if (typeof ui.adminDialog.showModal === 'function') {
      if (!ui.adminDialog.open) ui.adminDialog.showModal();
    } else {
      ui.adminDialog.setAttribute('open', '');
    }
    window.requestAnimationFrame(function focusTokenField() {
      ui.adminToken.focus();
    });
  }

  function closeAdminDialog() {
    if (state.loggingIn) return;
    if (typeof ui.adminDialog.close === 'function' && ui.adminDialog.open) {
      ui.adminDialog.close();
    } else {
      ui.adminDialog.removeAttribute('open');
    }
    resetAdminDialog();
  }

  async function handleAdminLogin(event) {
    event.preventDefault();
    if (state.loggingIn) return;

    const token = ui.adminToken.value.trim();
    if (!token) {
      showLoginMessage('请先输入 GitHub 管理员令牌。');
      ui.adminToken.focus();
      return;
    }

    hideLoginMessage();
    setLoginBusy(true);
    const result = await authenticateAdmin(token);

    if (!result.ok) {
      setLoginBusy(false);
      showLoginMessage(result.message);
      ui.adminToken.focus();
      ui.adminToken.select();
      return;
    }

    storeAdminToken(token);
    ui.adminToken.value = '';
    setLoginBusy(false);
    hideLoginMessage();
    enterAdminMode(token, result.config, result.sha);
    if (ui.adminDialog.open) ui.adminDialog.close();
    announce('管理员验证成功，现在可以修改锁门时间。');
    window.requestAnimationFrame(function focusAdminPanel() {
      ui.adminPanel.focus({ preventScroll: true });
    });
  }

  async function restoreAdminSession() {
    const token = readAdminToken();
    if (!token) return;
    const result = await authenticateAdmin(token);
    if (result.ok) {
      enterAdminMode(token, result.config, result.sha);
    } else {
      clearAdminToken();
    }
  }

  async function handleSaveClick() {
    if (!state.admin || state.saving) return;
    const draftText = readDraftText();
    if (!draftText) return;
    if (draftText === state.lockText) {
      updateDraftDirty();
      return;
    }

    const token = state.adminToken;
    if (!token) {
      exitAdminMode();
      return;
    }

    state.saving = true;
    syncAdminControls();
    setAdminHint('正在保存并同步给所有访客…', 'pending');

    const latest = await fetchLatestConfigWithToken(token);
    if (!latest.ok) {
      state.saving = false;
      syncAdminControls();
      const message = latest.message || apiFailureMessage(latest.result);
      setAdminHint(message, 'error');
      announce(`保存失败：${message}`);
      return;
    }

    const newConfig = {
      lockTime: draftText,
      updatedAt: new Date().toISOString(),
      updatedBy: SITE.owner,
    };
    const content = `${JSON.stringify(newConfig, null, 2)}\n`;
    const endpoint = `/repos/${SITE.owner}/${SITE.repo}/contents/${SITE.configPath}`;
    const putResult = await githubRequest(
      endpoint,
      {
        method: 'PUT',
        body: JSON.stringify({
          message: `设置锁门时间为 ${draftText}（北京时间）`,
          content: encodeBase64Utf8(content),
          sha: latest.sha,
          branch: SITE.branch,
        }),
      },
      token,
    );

    if (!putResult.ok) {
      state.saving = false;
      syncAdminControls();
      let message;
      if (putResult.status === 401) {
        message = '令牌已失效，设置尚未保存。请退出管理后重新验证。';
      } else if (putResult.status === 403) {
        message = 'GitHub 拒绝写入（403）。请确认令牌有 Contents 读写权限，或稍后重试。';
      } else if (putResult.status === 409) {
        message = '远端配置刚刚发生变化（409），请重新点击“保存并同步”。';
      } else if (putResult.status === 422) {
        message = 'GitHub 无法处理本次提交（422），设置尚未保存，请稍后重试。';
      } else {
        message = apiFailureMessage(putResult);
      }
      setAdminHint(message, 'error');
      announce(`保存失败：${message}`);
      return;
    }

    state.saving = false;
    state.configSha = putResult.data && putResult.data.content ? putResult.data.content.sha : latest.sha;
    applyConfig(newConfig, { announce: false });
    syncAdminControls();

    const successMessage = `已保存并同步：${draftText}（北京时间）`;
    const liveText = `已成功保存。锁门时间已设为 ${draftText}（北京时间）。`;
    setAdminHint(successMessage, 'success');
    announce(liveText);
    if (putResult.data && putResult.data.commit && putResult.data.commit.sha) {
      ui.adminHint.title = `提交 ${String(putResult.data.commit.sha).slice(0, 7)}`;
    }
  }

  function handleTestFillClick() {
    if (!state.admin || state.saving) return;
    const testTime = DormTime.nextTestTime(Date.now());
    ui.lockHour.value = String(testTime.hour);
    ui.lockMinute.value = String(testTime.minute);
    updateDraftDirty();
    announce(`已填入 ${testTime.text}。点击“保存并同步”后才会生效。`);
  }

  function handleLogoutClick() {
    if (state.saving) return;
    exitAdminMode();
  }

  function handleRestartClick() {
    rearmCountdown({ announce: true });
  }

  function bindEvents() {
    ui.lockHour.addEventListener('change', updateDraftDirty);
    ui.lockMinute.addEventListener('change', updateDraftDirty);

    ui.presetButtons.forEach(function bindPreset(button) {
      button.addEventListener('click', function handlePresetClick() {
        if (!state.admin || state.saving) return;
        const parsed = DormTime.parseLockTime(button.dataset.time);
        if (!parsed) return;
        ui.lockHour.value = String(parsed.hour);
        ui.lockMinute.value = String(parsed.minute);
        updateDraftDirty();
      });
    });

    ui.testBtn.addEventListener('click', handleTestFillClick);
    ui.logoutBtn.addEventListener('click', handleLogoutClick);
    ui.saveBtn.addEventListener('click', handleSaveClick);
    ui.restartBtn.addEventListener('click', handleRestartClick);

    ui.adminEntryBtn.addEventListener('click', openAdminDialog);
    ui.adminDialogClose.addEventListener('click', closeAdminDialog);
    ui.adminLoginCancel.addEventListener('click', closeAdminDialog);
    ui.adminLoginForm.addEventListener('submit', handleAdminLogin);

    ui.adminDialog.addEventListener('cancel', function handleDialogCancel() {
      resetAdminDialog();
    });
    ui.adminDialog.addEventListener('close', function handleDialogClose() {
      resetAdminDialog();
    });
    ui.adminDialog.addEventListener('click', function handleDialogBackdrop(event) {
      if (event.target === ui.adminDialog) closeAdminDialog();
    });

    document.addEventListener('visibilitychange', function handleVisibilityChange() {
      if (document.hidden) return;
      updateClock(Date.now());
      if (state.phase !== 'ended') {
        cancelScheduledFrame();
        tick();
      }
      if (!state.admin) syncSharedConfig({ announce: true });
    });
  }

  function start() {
    populateSelects();
    bindEvents();

    applyConfig({ lockTime: DEFAULT_LOCK_TIME, updatedAt: null, updatedBy: null }, { announce: false });
    syncAdminDraftFromConfig();
    syncSharedConfig({ announce: false, preferApi: true });

    const savedAdminToken = readAdminToken();
    if (savedAdminToken) restoreAdminSession();

    window.setInterval(function keepClockAlive() {
      updateClock(Date.now());
    }, 200);

    window.setInterval(function pollSharedConfig() {
      if (document.hidden || state.admin) return;
      syncSharedConfig({ announce: true });
    }, SYNC_INTERVAL_MS);
  }

  start();
})();
