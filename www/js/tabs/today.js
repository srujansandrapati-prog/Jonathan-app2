import {
  escapeHtml,
  todayISO,
  toast,
  openModal,
  closeModal,
  openFullscreen,
  closeFullscreen
} from '../core/ui.js';

const FOCUS_STORAGE_KEY = 'jonathan_active_focus_v4';
const FIRED_TRIGGERS_KEY = 'jonathan_fired_triggers_v4';

const CHECKIN_COPY = {
  'en-IN': {
    heading: 'Daily Check-In',
    prompt: 'How are you feeling right now?',
    placeholder: 'One-line intention or reflection...',
    save: 'Save Check-In',
    savedToast: 'Check-in saved!',
    moods: [
      { id: 'calm', label: 'Calm' },
      { id: 'focused', label: 'Focused' },
      { id: 'grateful', label: 'Grateful' },
      { id: 'tired', label: 'Tired' },
      { id: 'anxious', label: 'Anxious' }
    ],
    replies: {
      calm: 'Steady mind, steady progress. Have a peaceful session.',
      focused: 'Locked in and ready. Make this next block count.',
      grateful: 'Gratitude builds strength. Carry that energy today.',
      tired: 'Take a deep breath and start with one small step.',
      anxious: 'Slow down. Focus only on the single task in front of you.'
    }
  },
  'te-IN': {
    heading: 'రోజువారీ చెక్-ఇన్',
    prompt: 'ఇప్పుడు మీరు ఎలా ఫీల్ అవుతున్నారు?',
    placeholder: 'ఈ రోజు మీ లక్ష్యం లేదా ఆలోచన రాయండి...',
    save: 'సేవ్ చేయండి',
    savedToast: 'చెక్-ఇన్ సేవ్ అయింది!',
    moods: [
      { id: 'calm', label: 'ప్రశాంతం' },
      { id: 'focused', label: 'ఏకాగ్రత' },
      { id: 'grateful', label: 'కృతజ్ఞత' },
      { id: 'tired', label: 'అలసట' },
      { id: 'anxious', label: 'ఆందోళన' }
    ],
    replies: {
      calm: 'మనసు ప్రశాంతంగా ఉంటే పని సులభంగా అవుతుంది. ముందుకు సాగండి.',
      focused: 'మీ ఏకాగ్రత చాలా బాగుంది. ఈ సమయాన్ని చక్కగా ఉపయోగించుకోండి.',
      grateful: 'కృతజ్ఞతా భావం మనకు ఎంతో బలాన్ని ఇస్తుంది. శుభం కలగాలి.',
      tired: 'కొంచెం విశ్రాంతి తీసుకుని, చిన్న అడుగుతో మళ్ళీ మొదలుపెట్టండి.',
      anxious: 'కంగారు పడకండి. ఒక్క నిమిషం శ్వాస తీసుకుని, ముందున్న పనిని పూర్తి చేయండి.'
    }
  }
};

// ================= MODULE SINGLETON STATE =================
let activeSubTab = localStorage.getItem('jonathan_today_subtab_v4') || 'schedule';
let backgroundStarted = false;
let focusTickInterval = null;
let alarmSirenTimer = null;
let alarmAudioCtx = null;
let alarmOverlayOpen = false;
let currentMountRefresh = null;
let activeCtx = null;

// ================= TIME & STORAGE HELPERS =================
function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatMMSS(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return hrs > 0
    ? `${pad2(hrs)}:${pad2(mins)}:${pad2(secs)}`
    : `${pad2(mins)}:${pad2(secs)}`;
}

function nowHHMM() {
  const d = new Date();
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function diffMinutes(startHHMM, endHHMM) {
  if (!startHHMM || !endHHMM) return 45;
  const [sh, sm] = startHHMM.split(':').map(Number);
  const [eh, em] = endHHMM.split(':').map(Number);
  let diff = (eh * 60 + em) - (sh * 60 + sm);
  if (diff <= 0) diff += 24 * 60;
  return Math.max(5, Math.min(diff, 360));
}

function loadActiveFocus() {
  try {
    const raw = localStorage.getItem(FOCUS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveActiveFocus(state) {
  if (!state) {
    localStorage.removeItem(FOCUS_STORAGE_KEY);
  } else {
    localStorage.setItem(FOCUS_STORAGE_KEY, JSON.stringify(state));
  }
}

function getFocusRemainingSec(state) {
  if (!state) return 0;
  if (state.status === 'running' && state.endTimeMs) {
    return Math.max(0, Math.ceil((state.endTimeMs - Date.now()) / 1000));
  }
  return Math.max(0, Math.floor(state.remainingSec || 0));
}

function hasTriggeredKey(key) {
  try {
    const map = JSON.parse(localStorage.getItem(FIRED_TRIGGERS_KEY) || '{}');
    return Boolean(map[key]);
  } catch {
    return false;
  }
}

function markTriggeredKey(key) {
  try {
    const today = todayISO();
    const map = JSON.parse(localStorage.getItem(FIRED_TRIGGERS_KEY) || '{}');
    // Prune older days
    Object.keys(map).forEach((k) => {
      if (!k.startsWith(today)) delete map[k];
    });
    map[key] = true;
    localStorage.setItem(FIRED_TRIGGERS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

// ================= OFFLINE WEB AUDIO SIREN & CHIME =================
function playGentleChime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + i * 0.18 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.18 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.18);
      osc.stop(ctx.currentTime + i * 0.18 + 0.5);
    });
  } catch {
    // ignore autoplay restriction
  }
}

function startAlarmSiren() {
  stopAlarmSiren();
  const pulse = () => {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!alarmAudioCtx) alarmAudioCtx = new Ctx();
      if (alarmAudioCtx.state === 'suspended') alarmAudioCtx.resume();

      const now = alarmAudioCtx.currentTime;
      [880, 1046.5, 880].forEach((freq, idx) => {
        const osc = alarmAudioCtx.createOscillator();
        const gain = alarmAudioCtx.createGain();
        osc.type = 'square';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.18, now + idx * 0.18);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.18 + 0.14);
        osc.connect(gain);
        gain.connect(alarmAudioCtx.destination);
        osc.start(now + idx * 0.18);
        osc.stop(now + idx * 0.18 + 0.15);
      });
    } catch {
      // ignore if audio blocked prior to tap
    }
    if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
  };

  pulse();
  alarmSirenTimer = setInterval(pulse, 1400);
}

function stopAlarmSiren() {
  if (alarmSirenTimer) {
    clearInterval(alarmSirenTimer);
    alarmSirenTimer = null;
  }
  if (navigator.vibrate) navigator.vibrate(0);
}

// ================= BACKGROUND WATCHER (RELOAD-SAFE TIMER + ALARMS) =================
function ensureBackgroundEngine(ctx) {
  activeCtx = ctx;
  if (backgroundStarted) return;
  backgroundStarted = true;

  // Check every second for Focus completion + every minute for alarms/slots
  focusTickInterval = setInterval(async () => {
    // 1. Focus Timer completion check (works even while on other tabs!)
    const focus = loadActiveFocus();
    if (focus && focus.status === 'running') {
      const rem = getFocusRemainingSec(focus);
      const bannerTime = document.getElementById('live-focus-banner-time');
      if (bannerTime) bannerTime.textContent = formatMMSS(rem);
      if (rem <= 0) {
        await completeFocusSession(focus, true);
      }
    }

    // 2. Schedule Slot & Alarm trigger check (browser/foreground mode)
    if (!alarmOverlayOpen && activeCtx) {
      const hhmm = nowHHMM();
      const today = todayISO();

      const alarms = await activeCtx.db.getAll(activeCtx.STORES.ALARMS);
      for (const alarm of alarms) {
        if (!alarm.enabled || alarm.time !== hhmm) continue;
        const key = `${today}_alarm_${alarm.id}_${hhmm}`;
        if (!hasTriggeredKey(key)) {
          markTriggeredKey(key);
          openStrictAlarmOverlay(alarm);
          return;
        }
      }

      const slots = await activeCtx.db.getAll(activeCtx.STORES.SLOTS);
      for (const slot of slots) {
        if (!slot.reminder || slot.doneDate === today || slot.startTime !== hhmm) continue;
        const key = `${today}_slot_${slot.id}_${hhmm}`;
        if (!hasTriggeredKey(key)) {
          markTriggeredKey(key);
          openSlotReminderOverlay(slot);
          return;
        }
      }
    }
  }, 1000);

  // Listen for Native Capacitor Android lock-screen triggers (Phase 6)
  window.addEventListener('jonathan:alarm-triggered', async (e) => {
    const detail = e.detail || {};
    if (!activeCtx) return;

    if (detail.mode === 'slot' && detail.slotId) {
      const slot = await activeCtx.db.get(activeCtx.STORES.SLOTS, detail.slotId);
      if (slot) openSlotReminderOverlay(slot);
    } else if (detail.alarmId) {
      const alarm = await activeCtx.db.get(activeCtx.STORES.ALARMS, detail.alarmId);
      if (alarm) openStrictAlarmOverlay(alarm);
    }
  });
}

// ================= FOCUS TIMER ENGINE =================
async function startFocusSession({ label, minutes, slotId = null }) {
  const totalSeconds = Math.max(60, Math.round(minutes * 60));
  const state = {
    id: activeCtx.db.uid('focus'),
    label: label || 'Focus Session',
    slotId,
    totalSeconds,
    remainingSec: totalSeconds,
    status: 'running',
    endTimeMs: Date.now() + totalSeconds * 1000,
    startedAt: Date.now()
  };
  saveActiveFocus(state);
  openFocusFullscreen();
  if (currentMountRefresh) currentMountRefresh();
}

async function completeFocusSession(state, autoCompleted = false) {
  saveActiveFocus(null);
  const remaining = getFocusRemainingSec(state);
  const elapsedSec = autoCompleted
    ? state.totalSeconds
    : Math.max(60, state.totalSeconds - remaining);
  const durationMinutes = Math.max(1, Math.round(elapsedSec / 60));

  await activeCtx.db.put(activeCtx.STORES.FOCUS_SESSIONS, {
    id: state.id,
    label: state.label,
    slotId: state.slotId || null,
    durationMinutes,
    date: todayISO(),
    completedAt: Date.now()
  });

  // Mark linked slot done for today
  if (state.slotId) {
    const slot = await activeCtx.db.get(activeCtx.STORES.SLOTS, state.slotId);
    if (slot) {
      slot.doneDate = todayISO();
      await activeCtx.db.put(activeCtx.STORES.SLOTS, slot);
    }
  }

  playGentleChime();
  closeFullscreen();
  toast(`Logged ${durationMinutes} min focus: ${state.label}`);

  const lang = await activeCtx.db.getSetting('voice_lang', 'en-IN');
  const msg = lang.startsWith('te')
    ? `అభినందనలు! ${durationMinutes} నిమిషాల ఫోకస్ సెషన్ పూర్తయింది.`
    : `Great work! You completed ${durationMinutes} minutes of ${state.label}.`;
  activeCtx.nativeBridge.speak(msg, lang);

  if (currentMountRefresh) currentMountRefresh();
}

function openFocusFullscreen() {
  const initialState = loadActiveFocus();
  if (!initialState) return;

  let uiTimer = null;
  let unsubAudio = null;

  const cleanup = () => {
    if (uiTimer) clearInterval(uiTimer);
    if (unsubAudio) unsubAudio();
  };

  openFullscreen(`
    <div class="fs-shell">
      <div class="fs-top">
        <span class="badge" style="background:rgba(96,165,250,0.2); color:#BFDBFE;">FOCUS MODE</span>
        <button id="fs-minimize" class="fs-btn" type="button" style="padding:8px 14px; font-size:0.82rem;">Minimize</button>
      </div>

      <div class="fs-center">
        <div id="fs-focus-label" style="font-size:1.25rem; font-weight:700; color:#DBEAFE;">
          ${escapeHtml(initialState.label)}
        </div>
        <div id="fs-focus-clock" class="fs-clock">${formatMMSS(getFocusRemainingSec(initialState))}</div>
        <div class="fs-progress-track">
          <div id="fs-focus-bar" class="fs-progress-bar"></div>
        </div>
        <div id="fs-focus-status" style="font-size:0.84rem; color:#93C5FD;">
          ${initialState.status === 'running' ? 'Session running — safe across reloads' : 'Paused'}
        </div>

        <div class="fs-controls">
          <button id="fs-toggle" class="fs-btn fs-btn--primary" type="button">
            ${initialState.status === 'running' ? 'Pause' : 'Resume'}
          </button>
          <button id="fs-add5" class="fs-btn" type="button">+5 min</button>
          <button id="fs-finish" class="fs-btn" type="button">Finish &amp; Log</button>
          <button id="fs-cancel" class="fs-btn fs-btn--danger" type="button">Cancel</button>
        </div>
      </div>

      <div class="fs-music-bar">
        <div style="min-width:0; flex:1;">
          <div style="font-size:0.72rem; color:#93C5FD; font-weight:700;">BACKGROUND AUDIO</div>
          <div id="fs-music-title" style="font-size:0.88rem; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
            No track loaded
          </div>
        </div>
        <div style="display:flex; gap:6px;">
          <button id="fs-music-prev" class="fs-btn" type="button" style="padding:8px 10px;">⏮</button>
          <button id="fs-music-toggle" class="fs-btn fs-btn--primary" type="button" style="padding:8px 14px;">Play</button>
          <button id="fs-music-next" class="fs-btn" type="button" style="padding:8px 10px;">⏭</button>
        </div>
      </div>
    </div>
  `, {
    onMount(overlay) {
      const clockEl = overlay.querySelector('#fs-focus-clock');
      const barEl = overlay.querySelector('#fs-focus-bar');
      const statusEl = overlay.querySelector('#fs-focus-status');
      const toggleBtn = overlay.querySelector('#fs-toggle');
      const musicTitle = overlay.querySelector('#fs-music-title');
      const musicToggle = overlay.querySelector('#fs-music-toggle');

      const syncFocusUI = () => {
        const st = loadActiveFocus();
        if (!st) {
          cleanup();
          closeFullscreen();
          return;
        }
        const rem = getFocusRemainingSec(st);
        const pct = Math.min(100, Math.max(0, ((st.totalSeconds - rem) / st.totalSeconds) * 100));
        clockEl.textContent = formatMMSS(rem);
        barEl.style.width = `${pct}%`;
        toggleBtn.textContent = st.status === 'running' ? 'Pause' : 'Resume';
        statusEl.textContent = st.status === 'running'
          ? 'Session running — safe across reloads'
          : 'Paused';
      };

      const syncMusicUI = (audioState) => {
        if (audioState.track) {
          musicTitle.textContent = audioState.track.title;
          musicToggle.textContent = audioState.playing ? 'Pause' : 'Play';
        } else {
          musicTitle.textContent = 'Load music in Media tab';
          musicToggle.textContent = 'Play';
        }
      };

      syncFocusUI();
      syncMusicUI(activeCtx.audioDock.getState());
      uiTimer = setInterval(syncFocusUI, 500);
      unsubAudio = activeCtx.audioDock.subscribe(syncMusicUI);

      toggleBtn.addEventListener('click', () => {
        const st = loadActiveFocus();
        if (!st) return;
        if (st.status === 'running') {
          st.remainingSec = getFocusRemainingSec(st);
          st.endTimeMs = null;
          st.status = 'paused';
        } else {
          st.status = 'running';
          st.endTimeMs = Date.now() + st.remainingSec * 1000;
        }
        saveActiveFocus(st);
        syncFocusUI();
        if (currentMountRefresh) currentMountRefresh();
      });

      overlay.querySelector('#fs-add5').addEventListener('click', () => {
        const st = loadActiveFocus();
        if (!st) return;
        st.totalSeconds += 300;
        if (st.status === 'running') {
          st.endTimeMs += 300000;
        } else {
          st.remainingSec += 300;
        }
        saveActiveFocus(st);
        syncFocusUI();
        toast('Added 5 minutes');
      });

      overlay.querySelector('#fs-finish').addEventListener('click', async () => {
        const st = loadActiveFocus();
        cleanup();
        if (st) await completeFocusSession(st, false);
      });

      overlay.querySelector('#fs-cancel').addEventListener('click', () => {
        cleanup();
        saveActiveFocus(null);
        closeFullscreen();
        toast('Focus session cancelled');
        if (currentMountRefresh) currentMountRefresh();
      });

      overlay.querySelector('#fs-minimize').addEventListener('click', () => {
        cleanup();
        closeFullscreen();
        if (currentMountRefresh) currentMountRefresh();
      });

      musicToggle.addEventListener('click', () => {
        if (!activeCtx.audioDock.getState().track) {
          toast('Pick a track in the Media tab first');
          return;
        }
        activeCtx.audioDock.toggle();
      });
      overlay.querySelector('#fs-music-prev').addEventListener('click', () => activeCtx.audioDock.prev());
      overlay.querySelector('#fs-music-next').addEventListener('click', () => activeCtx.audioDock.next());
    }
  });
}

// ================= FULL-SCREEN SLOT REMINDER OVERLAY =================
async function openSlotReminderOverlay(slot) {
  alarmOverlayOpen = true;
  playGentleChime();
  const lang = await activeCtx.db.getSetting('voice_lang', 'en-IN');
  const spoken = lang.startsWith('te')
    ? `సమయం అయింది: ${slot.title}`
    : `Schedule reminder. Time for ${slot.title}.`;
  activeCtx.nativeBridge.speak(spoken, lang);

  const mins = diffMinutes(slot.startTime, slot.endTime);

  openFullscreen(`
    <div class="fs-shell">
      <div class="fs-top">
        <span class="badge" style="background:rgba(96,165,250,0.22); color:#BFDBFE;">SCHEDULE REMINDER</span>
        <span style="font-weight:700; color:#93C5FD;">${escapeHtml(slot.startTime)} – ${escapeHtml(slot.endTime)}</span>
      </div>

      <div class="fs-center">
        <div style="font-size:3rem; margin-bottom:10px;">⏰</div>
        <h2 style="margin:0 0 8px; font-size:1.8rem;">${escapeHtml(slot.title)}</h2>
        <p style="margin:0; color:#CBD5E1; font-size:0.95rem;">
          ${escapeHtml(slot.category || 'Routine')} · ${mins} minutes planned
        </p>

        <div class="fs-controls" style="margin-top:28px; flex-direction:column;">
          <button id="slot-rem-start" class="fs-btn fs-btn--primary" type="button" style="width:100%;">
            Start ${mins}m Focus Session
          </button>
          <button id="slot-rem-done" class="fs-btn" type="button" style="width:100%;">
            Mark Slot Done &amp; Close
          </button>
          <button id="slot-rem-dismiss" class="fs-btn" type="button" style="width:100%; opacity:0.8;">
            Dismiss
          </button>
        </div>
      </div>

      <div style="text-align:center; font-size:0.78rem; color:#94A3B8;">
        Jonathan Offline Schedule Engine
      </div>
    </div>
  `, {
    onMount(overlay) {
      overlay.querySelector('#slot-rem-start').addEventListener('click', () => {
        alarmOverlayOpen = false;
        closeFullscreen();
        startFocusSession({ label: slot.title, minutes: mins, slotId: slot.id });
      });

      overlay.querySelector('#slot-rem-done').addEventListener('click', async () => {
        slot.doneDate = todayISO();
        await activeCtx.db.put(activeCtx.STORES.SLOTS, slot);
        alarmOverlayOpen = false;
        closeFullscreen();
        toast('Slot marked complete');
        if (currentMountRefresh) currentMountRefresh();
      });

      overlay.querySelector('#slot-rem-dismiss').addEventListener('click', () => {
        alarmOverlayOpen = false;
        closeFullscreen();
      });
    }
  });
}

// ================= STRICT WAKE-UP ALARM (MATH & SHAKE CHALLENGES) =================
function generateMathProblem(difficulty) {
  const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
  if (difficulty === 'easy') {
    const a = rand(12, 48);
    const b = rand(11, 39);
    return { text: `${a} + ${b}`, answer: a + b };
  }
  if (difficulty === 'hard') {
    const a = rand(12, 24);
    const b = rand(6, 14);
    const c = rand(15, 65);
    return { text: `${a} × ${b} - ${c}`, answer: a * b - c };
  }
  // medium
  const a = rand(7, 16);
  const b = rand(4, 12);
  const c = rand(10, 45);
  return { text: `${a} × ${b} + ${c}`, answer: a * b + c };
}

async function openStrictAlarmOverlay(alarm) {
  alarmOverlayOpen = true;
  startAlarmSiren();

  const difficulty = alarm.difficulty || await activeCtx.db.getSetting('alarm_difficulty', 'medium');
  const challengeType = alarm.challenge || 'math';

  const onSolved = async (cleanupFn) => {
    if (cleanupFn) cleanupFn();
    stopAlarmSiren();
    alarmOverlayOpen = false;
    closeFullscreen();
    playGentleChime();
    toast(`Alarm dismissed: ${alarm.label || alarm.time}`);

    const lang = await activeCtx.db.getSetting('voice_lang', 'en-IN');
    const greet = lang.startsWith('te')
      ? 'శుభోదయం! అలారం ఆపివేయబడింది. ఈ రోజు గొప్పగా ప్రారంభించండి.'
      : `Good morning! Alarm dismissed. Time for ${alarm.label || 'your day'}.`;
    activeCtx.nativeBridge.speak(greet, lang);
  };

  if (challengeType === 'shake') {
    const targetShakes = difficulty === 'easy' ? 10 : difficulty === 'hard' ? 30 : 18;
    let count = 0;
    let lastShakeMs = 0;

    openFullscreen(`
      <div class="fs-shell" style="background:linear-gradient(180deg, #0F1F3D, #1E3A8A);">
        <div class="fs-top">
          <span class="badge badge--danger" style="background:#DC2626; color:#FFF;">WAKE-UP ALARM</span>
          <span style="font-weight:700;">${escapeHtml(alarm.time)}</span>
        </div>

        <div class="fs-center">
          <div style="font-size:1.3rem; font-weight:800;">${escapeHtml(alarm.label || 'Wake Up!')}</div>
          <div class="challenge-box">
            <div style="font-size:0.85rem; color:#BFDBFE; font-weight:700;">SHAKE CHALLENGE (${difficulty.toUpperCase()})</div>
            <div id="shake-counter" class="challenge-problem">0 / ${targetShakes}</div>
            <div class="fs-progress-track">
              <div id="shake-bar" class="fs-progress-bar"></div>
            </div>
            <p style="font-size:0.84rem; color:#DBEAFE; margin:8px 0 14px;">
              Shake your device firmly to silence the alarm.
            </p>
            <button id="shake-tap-fallback" class="fs-btn fs-btn--primary" type="button" style="width:100%;">
              Tap Rapidly (Sensor Fallback)
            </button>
          </div>
        </div>

        <div style="text-align:center; font-size:0.78rem; color:#CBD5E1;">
          Strict mode active — complete the challenge to stop ringing
        </div>
      </div>
    `, {
      onMount(overlay) {
        const counterEl = overlay.querySelector('#shake-counter');
        const barEl = overlay.querySelector('#shake-bar');

        const increment = () => {
          count += 1;
          counterEl.textContent = `${Math.min(count, targetShakes)} / ${targetShakes}`;
          barEl.style.width = `${Math.min(100, (count / targetShakes) * 100)}%`;
          activeCtx.nativeBridge.haptic('MEDIUM');
          if (count >= targetShakes) {
            onSolved(() => window.removeEventListener('devicemotion', onMotion));
          }
        };

        const onMotion = (e) => {
          const acc = e.accelerationIncludingGravity || e.acceleration;
          if (!acc) return;
          const mag = Math.sqrt((acc.x || 0) ** 2 + (acc.y || 0) ** 2 + (acc.z || 0) ** 2);
          const now = Date.now();
          if (mag > 19 && now - lastShakeMs > 260) {
            lastShakeMs = now;
            increment();
          }
        };

        window.addEventListener('devicemotion', onMotion);
        overlay.querySelector('#shake-tap-fallback').addEventListener('click', increment);
      }
    });
    return;
  }

  // Default: Strict Math Challenge
  const totalQuestions = difficulty === 'easy' ? 2 : 3;
  let solved = 0;
  let current = generateMathProblem(difficulty);

  openFullscreen(`
    <div class="fs-shell" style="background:linear-gradient(180deg, #0F1F3D, #1E3A8A);">
      <div class="fs-top">
        <span class="badge" style="background:#DC2626; color:#FFF;">WAKE-UP ALARM</span>
        <span style="font-weight:700;">${escapeHtml(alarm.time)}</span>
      </div>

      <div class="fs-center">
        <div style="font-size:1.3rem; font-weight:800;">${escapeHtml(alarm.label || 'Wake Up!')}</div>
        <div id="math-box" class="challenge-box">
          <div id="math-step" style="font-size:0.84rem; color:#BFDBFE; font-weight:700;">
            MATH CHALLENGE · PROBLEM 1 OF ${totalQuestions} (${difficulty.toUpperCase()})
          </div>
          <div id="math-problem" class="challenge-problem">${current.text} = ?</div>
          <form id="math-form" autocomplete="off">
            <input id="math-answer" class="challenge-input" type="number" inputmode="numeric" placeholder="Enter answer" required />
            <button class="fs-btn fs-btn--primary" type="submit" style="width:100%; margin-top:12px;">
              Submit Answer
            </button>
          </form>
          <div id="math-feedback" style="min-height:20px; margin-top:8px; font-size:0.84rem; color:#FCA5A5;"></div>
        </div>
      </div>

      <div style="text-align:center; font-size:0.78rem; color:#CBD5E1;">
        Strict mode active — solve all ${totalQuestions} problems to stop ringing
      </div>
    </div>
  `, {
    onMount(overlay) {
      const box = overlay.querySelector('#math-box');
      const stepEl = overlay.querySelector('#math-step');
      const probEl = overlay.querySelector('#math-problem');
      const inputEl = overlay.querySelector('#math-answer');
      const fbEl = overlay.querySelector('#math-feedback');
      inputEl.focus();

      overlay.querySelector('#math-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const val = Number(inputEl.value.trim());
        if (val === current.answer) {
          solved += 1;
          activeCtx.nativeBridge.haptic('MEDIUM');
          if (solved >= totalQuestions) {
            onSolved();
            return;
          }
          current = generateMathProblem(difficulty);
          stepEl.textContent = `MATH CHALLENGE · PROBLEM ${solved + 1} OF ${totalQuestions} (${difficulty.toUpperCase()})`;
          probEl.textContent = `${current.text} = ?`;
          inputEl.value = '';
          fbEl.textContent = '';
          inputEl.focus();
        } else {
          fbEl.textContent = 'Incorrect — try again!';
          box.classList.remove('shake-error');
          void box.offsetWidth;
          box.classList.add('shake-error');
          inputEl.select();
        }
      });
    }
  });
}

// ================= MAIN TAB MOUNT =================
export async function mount(container, ctx) {
  ensureBackgroundEngine(ctx);

  let checkinLang = await ctx.db.getSetting('voice_lang', 'en-IN');
  if (!CHECKIN_COPY[checkinLang]) checkinLang = 'en-IN';
  let selectedMood = 'focused';

  const render = async () => {
    const today = todayISO();
    const [slots, tasks, alarms, focusSessions, checkins] = await Promise.all([
      ctx.db.getAll(ctx.STORES.SLOTS),
      ctx.db.getAll(ctx.STORES.TASKS),
      ctx.db.getAll(ctx.STORES.ALARMS),
      ctx.db.getAll(ctx.STORES.FOCUS_SESSIONS),
      ctx.db.getByIndex(ctx.STORES.CHECKINS, 'date', today)
    ]);

    slots.sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
    alarms.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    focusSessions.sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));

    const todayTasks = tasks.filter((t) => !t.date || t.date === today || !t.completed);
    const doneTasks = todayTasks.filter((t) => t.completed).length;
    const doneSlots = slots.filter((s) => s.doneDate === today).length;
    const todayFocusMins = focusSessions
      .filter((f) => f.date === today)
      .reduce((sum, f) => sum + (Number(f.durationMinutes) || 0), 0);

    const activeFocus = loadActiveFocus();
    const latestCheckin = checkins.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] || null;

    container.innerHTML = `
      ${activeFocus ? `
        <div class="today-banner">
          <div>
            <div class="today-banner__label">${activeFocus.status === 'running' ? '● FOCUS ACTIVE' : '❚❚ FOCUS PAUSED'} · ${escapeHtml(activeFocus.label)}</div>
            <div id="live-focus-banner-time" class="today-banner__time">${formatMMSS(getFocusRemainingSec(activeFocus))}</div>
          </div>
          <button id="btn-open-live-focus" class="btn btn-secondary btn-sm" type="button">Full Screen</button>
        </div>
      ` : ''}

      <div class="summary-strip">
        <div class="summary-pill">
          <div class="summary-pill__val">${todayFocusMins}m</div>
          <div class="summary-pill__lbl">Focus Today</div>
        </div>
        <div class="summary-pill">
          <div class="summary-pill__val">${doneSlots}/${slots.length}</div>
          <div class="summary-pill__lbl">Slots Done</div>
        </div>
        <div class="summary-pill">
          <div class="summary-pill__val">${doneTasks}/${todayTasks.length}</div>
          <div class="summary-pill__lbl">Tasks Done</div>
        </div>
      </div>

      <div class="sub-tabs" role="tablist">
        <button class="sub-tab ${activeSubTab === 'schedule' ? 'active' : ''}" data-sub="schedule" type="button">Schedule</button>
        <button class="sub-tab ${activeSubTab === 'tasks' ? 'active' : ''}" data-sub="tasks" type="button">Tasks</button>
        <button class="sub-tab ${activeSubTab === 'focus' ? 'active' : ''}" data-sub="focus" type="button">Focus</button>
        <button class="sub-tab ${activeSubTab === 'alarms' ? 'active' : ''}" data-sub="alarms" type="button">Alarms</button>
      </div>

      <div id="today-sub-view"></div>
    `;

    container.querySelector('#btn-open-live-focus')?.addEventListener('click', openFocusFullscreen);

        container.querySelectorAll('.sub-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSubTab = btn.dataset.sub;
        localStorage.setItem('jonathan_today_subtab_v4', activeSubTab);
        render();
      });
    });

    const view = container.querySelector('#today-sub-view');
    if (activeSubTab === 'schedule') {
      renderScheduleAndCheckin(view, { slots, today, latestCheckin });
    } else if (activeSubTab === 'tasks') {
      renderTasksView(view, { todayTasks, today });
    } else if (activeSubTab === 'focus') {
      renderFocusView(view, { focusSessions, todayFocusMins, slots });
    } else {
      renderAlarmsView(view, { alarms });
    }
  };

  // ---------- SUB-VIEW 1: SCHEDULE SLOTS + BILINGUAL CHECK-IN ----------
  function renderScheduleAndCheckin(view, { slots, today, latestCheckin }) {
    const copy = CHECKIN_COPY[checkinLang];

    view.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Daily Schedule Slots</h2>
          <button id="btn-add-slot" class="btn btn-primary btn-sm" type="button">+ Slot</button>
        </div>

        ${slots.length === 0 ? `
          <div class="empty-state">
            <p style="margin:0 0 10px;">No schedule slots added yet.</p>
            <button id="btn-seed-slots" class="btn btn-secondary btn-sm" type="button">Load Starter Study Routine</button>
          </div>
        ` : `
          <div class="slot-list">
            ${slots.map((slot) => {
              const done = slot.doneDate === today;
              const mins = diffMinutes(slot.startTime, slot.endTime);
              return `
                <div class="slot-item ${done ? 'is-done' : ''}" data-slot-id="${escapeHtml(slot.id)}">
                  <div class="slot-item__top">
                    <div>
                      <div class="slot-item__time">${escapeHtml(slot.startTime)} – ${escapeHtml(slot.endTime)} · ${mins}m</div>
                      <div class="slot-item__title">${escapeHtml(slot.title)}</div>
                    </div>
                    <span class="badge ${done ? 'badge--navy' : ''}">${escapeHtml(slot.category || 'Study')}</span>
                  </div>
                  <div class="slot-item__actions">
                    <button class="btn btn-primary btn-sm" data-act="focus" type="button">▶ Focus</button>
                    <button class="btn btn-secondary btn-sm" data-act="toggle" type="button">${done ? 'Undo' : '✓ Done'}</button>
                    <button class="btn btn-secondary btn-sm" data-act="remind" type="button" title="Test Reminder">🔔</button>
                    <button class="btn btn-secondary btn-sm" data-act="edit" type="button">Edit</button>
                    <button class="btn btn-danger btn-sm" data-act="delete" type="button">✕</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${escapeHtml(copy.heading)}</h2>
          <div style="display:flex; gap:4px;">
            <button class="chip ${checkinLang === 'en-IN' ? 'active' : ''}" data-lang="en-IN" type="button">EN</button>
            <button class="chip ${checkinLang === 'te-IN' ? 'active' : ''}" data-lang="te-IN" type="button">తెలుగు</button>
          </div>
        </div>
        <p style="margin:0 0 10px; font-size:0.86rem; color:var(--text-secondary);">${escapeHtml(copy.prompt)}</p>
        <div class="chip-row">
          ${copy.moods.map((m) => `
            <button class="chip ${selectedMood === m.id ? 'active' : ''}" data-mood="${m.id}" type="button">${escapeHtml(m.label)}</button>
          `).join('')}
        </div>
        <div style="display:flex; gap:8px;">
          <input id="checkin-note" class="input" type="text" placeholder="${escapeHtml(copy.placeholder)}" />
          <button id="btn-save-checkin" class="btn btn-navy btn-sm" type="button" style="white-space:nowrap;">${escapeHtml(copy.save)}</button>
        </div>
        ${latestCheckin ? `
          <div style="margin-top:10px; padding:10px 12px; border-radius:10px; background:var(--bg-subtle); font-size:0.82rem; color:var(--navy-700);">
            <strong>Latest today:</strong> ${escapeHtml(latestCheckin.moodLabel || latestCheckin.mood)}
            ${latestCheckin.note ? ` — "${escapeHtml(latestCheckin.note)}"` : ''}
          </div>
        ` : ''}
      </div>
    `;

    view.querySelector('#btn-add-slot').addEventListener('click', () => openSlotModal());

    view.querySelector('#btn-seed-slots')?.addEventListener('click', async () => {
      const starter = [
        { startTime: '05:30', endTime: '06:30', title: 'Morning Prayer & Exercise', category: 'Routine', reminder: true },
        { startTime: '07:00', endTime: '09:30', title: 'Core Engineering Study Block 1', category: 'Study', reminder: true },
        { startTime: '10:00', endTime: '12:30', title: 'PYQ Practice & Mock Drill', category: 'Practice', reminder: true },
        { startTime: '15:00', endTime: '17:00', title: 'Revision & Formula Notes', category: 'Revision', reminder: true },
        { startTime: '21:30', endTime: '22:00', title: 'Night Diary & Reflection', category: 'Diary', reminder: true }
      ];
      for (const s of starter) {
        await ctx.db.put(ctx.STORES.SLOTS, s);
      }
      toast('Starter routine added');
      render();
    });

    view.querySelectorAll('.slot-item').forEach((el) => {
      const slot = slots.find((s) => s.id === el.dataset.slotId);
      if (!slot) return;

      el.querySelector('[data-act="focus"]').addEventListener('click', () => {
        startFocusSession({
          label: slot.title,
          minutes: diffMinutes(slot.startTime, slot.endTime),
          slotId: slot.id
        });
      });

      el.querySelector('[data-act="toggle"]').addEventListener('click', async () => {
        slot.doneDate = slot.doneDate === today ? null : today;
        await ctx.db.put(ctx.STORES.SLOTS, slot);
        ctx.nativeBridge.haptic('LIGHT');
        render();
      });

      el.querySelector('[data-act="remind"]').addEventListener('click', () => {
        openSlotReminderOverlay(slot);
      });

      el.querySelector('[data-act="edit"]').addEventListener('click', () => openSlotModal(slot));

      el.querySelector('[data-act="delete"]').addEventListener('click', async () => {
        await ctx.db.remove(ctx.STORES.SLOTS, slot.id);
        await ctx.nativeBridge.cancelNativeAlarm(slot.id);
        toast('Slot deleted');
        render();
      });
    });

    view.querySelectorAll('[data-lang]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        checkinLang = btn.dataset.lang;
        await ctx.db.setSetting('voice_lang', checkinLang);
        render();
      });
    });

    view.querySelectorAll('[data-mood]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedMood = btn.dataset.mood;
        view.querySelectorAll('[data-mood]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    view.querySelector('#btn-save-checkin').addEventListener('click', async () => {
      const note = view.querySelector('#checkin-note').value.trim();
      const moodObj = copy.moods.find((m) => m.id === selectedMood) || copy.moods[0];
      await ctx.db.put(ctx.STORES.CHECKINS, {
        date: today,
        lang: checkinLang,
        mood: moodObj.id,
        moodLabel: moodObj.label,
        note
      });
      toast(copy.savedToast);
      ctx.nativeBridge.speak(copy.replies[moodObj.id] || '', checkinLang);
      render();
    });
  }

  function openSlotModal(existing = null) {
    openModal(`
      <div class="card-header">
        <h3 class="card-title">${existing ? 'Edit Schedule Slot' : 'New Schedule Slot'}</h3>
        <button id="m-close" class="btn btn-secondary btn-sm" type="button">✕</button>
      </div>
      <form id="slot-form">
        <div class="form-group">
          <label class="form-label">Slot Title</label>
          <input id="sf-title" class="input" type="text" value="${escapeHtml(existing?.title || '')}" placeholder="e.g., Power Systems Revision" required />
        </div>
        <div class="form-row form-group">
          <div>
            <label class="form-label">Start Time</label>
            <input id="sf-start" class="input" type="time" value="${escapeHtml(existing?.startTime || '07:00')}" required />
          </div>
          <div>
            <label class="form-label">End Time</label>
            <input id="sf-end" class="input" type="time" value="${escapeHtml(existing?.endTime || '08:30')}" required />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Category</label>
          <select id="sf-cat" class="select">
            ${['Study', 'Practice', 'Revision', 'Exercise', 'Routine', 'Diary'].map((c) => `
              <option value="${c}" ${existing?.category === c ? 'selected' : ''}>${c}</option>
            `).join('')}
          </select>
        </div>
        <label style="display:flex; align-items:center; gap:8px; margin-bottom:16px; font-size:0.88rem;">
          <input id="sf-rem" type="checkbox" ${existing?.reminder !== false ? 'checked' : ''} />
          Full-screen slot reminder at start time
        </label>
        <button class="btn btn-primary" type="submit" style="width:100%;">Save Slot</button>
      </form>
    `, {
      onMount(sheet, close) {
        sheet.querySelector('#m-close').addEventListener('click', close);
        sheet.querySelector('#slot-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const record = await ctx.db.put(ctx.STORES.SLOTS, {
            ...(existing || {}),
            title: sheet.querySelector('#sf-title').value.trim(),
            startTime: sheet.querySelector('#sf-start').value,
            endTime: sheet.querySelector('#sf-end').value,
            category: sheet.querySelector('#sf-cat').value,
            reminder: sheet.querySelector('#sf-rem').checked
          });
          if (record.reminder) {
            await ctx.nativeBridge.scheduleNativeAlarm({
              id: record.id,
              mode: 'slot',
              time: record.startTime,
              label: record.title
            });
          } else {
            await ctx.nativeBridge.cancelNativeAlarm(record.id);
          }
          close();
          toast('Schedule slot saved');
          render();
        });
      }
    });
  }

  // ---------- SUB-VIEW 2: DAILY TASKS ----------
  function renderTasksView(view, { todayTasks, today }) {
    const sorted = [...todayTasks].sort((a, b) => Number(a.completed) - Number(b.completed));

    view.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Today's Tasks</h2>
          ${sorted.some((t) => t.completed) ? `<button id="btn-clear-done" class="btn btn-secondary btn-sm" type="button">Clear Done</button>` : ''}
        </div>
        <form id="task-add-form" style="display:flex; gap:8px; margin-bottom:14px;">
          <input id="task-input" class="input" type="text" placeholder="Add a task or habit..." required />
          <button class="btn btn-primary" type="submit">Add</button>
        </form>

        ${sorted.length === 0 ? `
          <div class="empty-state">No tasks yet. Add your top priorities for today.</div>
        ` : `
          <div class="task-list">
            ${sorted.map((t) => `
              <div class="task-row ${t.completed ? 'is-done' : ''}" data-task-id="${escapeHtml(t.id)}">
                <button class="task-check" data-act="toggle" type="button" aria-label="Toggle task">${t.completed ? '✓' : ''}</button>
                <div class="task-text">${escapeHtml(t.text)}</div>
                <button class="btn btn-danger btn-sm" data-act="delete" type="button" style="padding:4px 9px;">✕</button>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    `;

    view.querySelector('#task-add-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = view.querySelector('#task-input');
      const text = input.value.trim();
      if (!text) return;
      await ctx.db.put(ctx.STORES.TASKS, { text, date: today, completed: false });
      input.value = '';
      render();
    });

    view.querySelector('#btn-clear-done')?.addEventListener('click', async () => {
      for (const t of sorted.filter((x) => x.completed)) {
        await ctx.db.remove(ctx.STORES.TASKS, t.id);
      }
      toast('Cleared completed tasks');
      render();
    });

    view.querySelectorAll('.task-row').forEach((row) => {
      const task = sorted.find((t) => t.id === row.dataset.taskId);
      if (!task) return;
      row.querySelector('[data-act="toggle"]').addEventListener('click', async () => {
        task.completed = !task.completed;
        await ctx.db.put(ctx.STORES.TASKS, task);
        ctx.nativeBridge.haptic('LIGHT');
        render();
      });
      row.querySelector('[data-act="delete"]').addEventListener('click', async () => {
        await ctx.db.remove(ctx.STORES.TASKS, task.id);
        render();
      });
    });
  }

  // ---------- SUB-VIEW 3: FOCUS LAUNCHER & STUDY HISTORY ----------
  function renderFocusView(view, { focusSessions, todayFocusMins, slots }) {
    const totalAllMins = focusSessions.reduce((s, f) => s + (Number(f.durationMinutes) || 0), 0);

    view.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Full-Screen Focus Timer</h2>
          <span class="badge">Reload-Safe</span>
        </div>
        <div class="form-group">
          <label class="form-label">What are you focusing on?</label>
          <input id="focus-label-in" class="input" type="text" placeholder="e.g., Control Systems PYQs" />
        </div>
        <div class="form-group">
          <label class="form-label">Link to Schedule Slot (Optional)</label>
          <select id="focus-slot-in" class="select">
            <option value="">None (Standalone session)</option>
            ${slots.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.startTime)} · ${escapeHtml(s.title)}</option>`).join('')}
          </select>
        </div>
        <div class="chip-row" id="focus-presets">
          ${[25, 45, 60, 90].map((m) => `
            <button class="chip ${m === 45 ? 'active' : ''}" data-mins="${m}" type="button">${m} min</button>
          `).join('')}
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          <input id="focus-custom-mins" class="input" type="number" min="1" max="360" value="45" style="max-width:110px;" />
          <button id="btn-launch-focus" class="btn btn-primary" type="button" style="flex:1;">Start Focus Session</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Study History</h2>
          <span class="badge badge--navy">${todayFocusMins}m today · ${totalAllMins}m total</span>
        </div>
        ${focusSessions.length === 0 ? `
          <div class="empty-state">Completed focus sessions will appear here automatically.</div>
        ` : `
          <div class="history-list">
            ${focusSessions.slice(0, 20).map((f) => `
              <div class="task-row">
                <div style="flex:1;">
                  <div style="font-weight:700; font-size:0.9rem; color:var(--navy-900);">${escapeHtml(f.label)}</div>
                  <div style="font-size:0.76rem; color:var(--text-muted);">${escapeHtml(f.date)} · ${f.durationMinutes} min</div>
                </div>
                <button class="btn btn-danger btn-sm" data-del-focus="${escapeHtml(f.id)}" type="button" style="padding:4px 9px;">✕</button>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    `;

    const minsInput = view.querySelector('#focus-custom-mins');
    const labelInput = view.querySelector('#focus-label-in');
    const slotSelect = view.querySelector('#focus-slot-in');

    view.querySelectorAll('#focus-presets .chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        minsInput.value = btn.dataset.mins;
        view.querySelectorAll('#focus-presets .chip').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    slotSelect.addEventListener('change', () => {
      const s = slots.find((x) => x.id === slotSelect.value);
      if (s) {
        labelInput.value = s.title;
        minsInput.value = diffMinutes(s.startTime, s.endTime);
      }
    });

    view.querySelector('#btn-launch-focus').addEventListener('click', () => {
      const mins = Math.max(1, Number(minsInput.value) || 45);
      const label = labelInput.value.trim() || 'Deep Focus';
      startFocusSession({ label, minutes: mins, slotId: slotSelect.value || null });
    });

    view.querySelectorAll('[data-del-focus]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await ctx.db.remove(ctx.STORES.FOCUS_SESSIONS, btn.dataset.delFocus);
        render();
      });
    });
  }

  // ---------- SUB-VIEW 4: STANDALONE WAKE-UP ALARMS ----------
  function renderAlarmsView(view, { alarms }) {
    view.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Wake-Up Alarms</h2>
          <button id="btn-add-alarm" class="btn btn-primary btn-sm" type="button">+ Alarm</button>
        </div>

        ${alarms.length === 0 ? `
          <div class="empty-state">
            No alarms set. Add a strict Math or Shake wake-up alarm to beat snoozing.
          </div>
        ` : `
          <div class="alarm-list">
            ${alarms.map((a) => `
              <div class="alarm-card" data-alarm-id="${escapeHtml(a.id)}">
                <div class="alarm-card__top">
                  <div>
                    <div class="alarm-time">${escapeHtml(a.time)}</div>
                    <div class="alarm-meta">${escapeHtml(a.label || 'Wake Up Alarm')}</div>
                  </div>
                  <label class="switch" aria-label="Toggle alarm">
                    <input type="checkbox" data-act="toggle" ${a.enabled ? 'checked' : ''} />
                    <span class="switch-slider"></span>
                  </label>
                </div>
                <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px;">
                  <div style="display:flex; gap:6px;">
                    <span class="badge">${a.challenge === 'shake' ? 'Shake Challenge' : 'Math Challenge'}</span>
                    <span class="badge badge--navy">${escapeHtml((a.difficulty || 'medium').toUpperCase())}</span>
                  </div>
                  <div style="display:flex; gap:6px;">
                    <button class="btn btn-secondary btn-sm" data-act="test" type="button">Test Ring</button>
                    <button class="btn btn-secondary btn-sm" data-act="edit" type="button">Edit</button>
                    <button class="btn btn-danger btn-sm" data-act="delete" type="button">✕</button>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    `;

    view.querySelector('#btn-add-alarm').addEventListener('click', () => openAlarmModal());

    view.querySelectorAll('.alarm-card').forEach((card) => {
      const alarm = alarms.find((a) => a.id === card.dataset.alarmId);
      if (!alarm) return;

      card.querySelector('[data-act="toggle"]').addEventListener('change', async (e) => {
        alarm.enabled = e.target.checked;
        await ctx.db.put(ctx.STORES.ALARMS, alarm);
        if (alarm.enabled) {
          await ctx.nativeBridge.scheduleNativeAlarm({ ...alarm, mode: 'alarm' });
          toast(`Alarm set for ${alarm.time}`);
        } else {
          await ctx.nativeBridge.cancelNativeAlarm(alarm.id);
          toast('Alarm turned off');
        }
      });

      card.querySelector('[data-act="test"]').addEventListener('click', () => {
        openStrictAlarmOverlay(alarm);
      });

      card.querySelector('[data-act="edit"]').addEventListener('click', () => openAlarmModal(alarm));

      card.querySelector('[data-act="delete"]').addEventListener('click', async () => {
        await ctx.db.remove(ctx.STORES.ALARMS, alarm.id);
        await ctx.nativeBridge.cancelNativeAlarm(alarm.id);
        toast('Alarm deleted');
        render();
      });
    });
  }

  function openAlarmModal(existing = null) {
    openModal(`
      <div class="card-header">
        <h3 class="card-title">${existing ? 'Edit Alarm' : 'New Strict Alarm'}</h3>
        <button id="am-close" class="btn btn-secondary btn-sm" type="button">✕</button>
      </div>
      <form id="alarm-form">
        <div class="form-group">
          <label class="form-label">Wake-Up Time</label>
          <input id="af-time" class="input" type="time" value="${escapeHtml(existing?.time || '05:00')}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Label</label>
          <input id="af-label" class="input" type="text" value="${escapeHtml(existing?.label || 'Morning Wake-Up')}" placeholder="Alarm label" />
        </div>
        <div class="form-row form-group">
          <div>
            <label class="form-label">Dismissal Challenge</label>
            <select id="af-challenge" class="select">
              <option value="math" ${existing?.challenge !== 'shake' ? 'selected' : ''}>Math Problems</option>
              <option value="shake" ${existing?.challenge === 'shake' ? 'selected' : ''}>Shake Device</option>
            </select>
          </div>
          <div>
            <label class="form-label">Difficulty</label>
            <select id="af-diff" class="select">
              <option value="easy" ${existing?.difficulty === 'easy' ? 'selected' : ''}>Easy</option>
              <option value="medium" ${!existing?.difficulty || existing?.difficulty === 'medium' ? 'selected' : ''}>Medium</option>
              <option value="hard" ${existing?.difficulty === 'hard' ? 'selected' : ''}>Hard</option>
            </select>
          </div>
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%;">Save Alarm</button>
      </form>
    `, {
      onMount(sheet, close) {
        sheet.querySelector('#am-close').addEventListener('click', close);
        sheet.querySelector('#alarm-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const record = await ctx.db.put(ctx.STORES.ALARMS, {
            ...(existing || {}),
            time: sheet.querySelector('#af-time').value,
            label: sheet.querySelector('#af-label').value.trim() || 'Wake-Up Alarm',
            challenge: sheet.querySelector('#af-challenge').value,
            difficulty: sheet.querySelector('#af-diff').value,
            enabled: existing ? existing.enabled : true
          });
          if (record.enabled) {
            await ctx.nativeBridge.scheduleNativeAlarm({ ...record, mode: 'alarm' });
          }
          close();
          toast(`Alarm saved for ${record.time}`);
          render();
        });
      }
    });
  }

  currentMountRefresh = render;
  await render();

  return () => {
    if (currentMountRefresh === render) currentMountRefresh = null;
  };
}
