/* Fake-call PWA logic: setup -> black idle screen -> incoming call -> in-call. */

(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const screens = {
    setup: $("screen-setup"),
    idle: $("screen-idle"),
    incoming: $("screen-incoming"),
    incall: $("screen-incall"),
  };

  const els = {
    name: $("caller-name"),
    sub: $("caller-sub"),
    photo: $("caller-photo"),
    clearPhoto: $("clear-photo"),
    delayGrid: $("delay-grid"),
    customDelay: $("custom-delay"),
    ringSound: $("ring-sound"),
    start: $("start-btn"),

    incomingBg: $("incoming-bg"),
    incomingName: $("incoming-name"),
    incomingSub: $("incoming-sub"),
    decline: $("decline-btn"),
    accept: $("accept-btn"),

    incallBg: $("incall-bg"),
    incallName: $("incall-name"),
    callTimer: $("call-timer"),
    mute: $("mute-btn"),
    speaker: $("speaker-btn"),
    keypadBtn: $("keypad-btn"),
    keypadSheet: $("keypad-sheet"),
    keypadDisplay: $("keypad-display"),
    keypadHide: $("keypad-hide"),
    end: $("end-btn"),
  };

  // ---------- state ----------

  const STORAGE_KEY = "fakecall-settings";

  const state = {
    delaySeconds: 30,
    photoDataUrl: null,
    ringTimerId: null,
    ringDueAt: null,
    callTimerId: null,
    callStartedAt: null,
    wakeLock: null,
  };

  // ---------- settings persistence ----------

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        name: els.name.value,
        sub: els.sub.value,
        delaySeconds: state.delaySeconds,
        customDelay: els.customDelay.value,
        ringSound: els.ringSound.checked,
        photoDataUrl: state.photoDataUrl,
      }));
    } catch (_) { /* storage full (big photo) — keep going without persisting */ }
  }

  function loadSettings() {
    let s;
    try { s = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (_) { return; }
    if (!s) return;
    if (typeof s.name === "string") els.name.value = s.name;
    if (typeof s.sub === "string") els.sub.value = s.sub;
    if (typeof s.customDelay === "string") els.customDelay.value = s.customDelay;
    if (typeof s.ringSound === "boolean") els.ringSound.checked = s.ringSound;
    if (typeof s.photoDataUrl === "string") setPhoto(s.photoDataUrl);
    if (typeof s.delaySeconds === "number") {
      state.delaySeconds = s.delaySeconds;
      for (const btn of els.delayGrid.querySelectorAll("button")) {
        btn.classList.toggle("selected", Number(btn.dataset.delay) === s.delaySeconds && !s.customDelay);
      }
    }
  }

  function setPhoto(dataUrl) {
    state.photoDataUrl = dataUrl || null;
    els.clearPhoto.hidden = !dataUrl;
    for (const bg of [els.incomingBg, els.incallBg]) {
      if (dataUrl) {
        bg.style.backgroundImage = `url("${dataUrl}")`;
        bg.classList.add("has-photo");
      } else {
        bg.style.backgroundImage = "";
        bg.classList.remove("has-photo");
      }
    }
  }

  // ---------- navigation ----------

  function show(name) {
    for (const [key, el] of Object.entries(screens)) {
      el.classList.toggle("active", key === name);
    }
  }

  // ---------- audio (all synthesized on-device; nothing to download) ----------

  let audioCtx = null;

  function ensureAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
    // iOS unlock: play a tick of silence inside the user gesture.
    const buf = audioCtx.createBuffer(1, 1, 22050);
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.connect(audioCtx.destination);
    src.start(0);
  }

  function marimbaNote(freq, when, duration, gainValue) {
    const osc = audioCtx.createOscillator();
    const partial = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    partial.type = "sine";
    partial.frequency.value = freq * 4; // bright wooden overtone
    const pGain = audioCtx.createGain();
    pGain.gain.value = 0.18;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(gainValue, when + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    osc.connect(gain);
    partial.connect(pGain).connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(when); osc.stop(when + duration + 0.05);
    partial.start(when); partial.stop(when + duration + 0.05);
  }

  // Marimba-style riff reminiscent of a classic iPhone ringtone.
  const RIFF = [
    // [semitone offset from E5, beat position in 16ths]
    [0, 0], [7, 1], [12, 2], [7, 3],
    [0, 4], [7, 5], [12, 6], [7, 7],
    [2, 8], [9, 9], [14, 10], [9, 11],
    [2, 12], [9, 13], [14, 14], [9, 15],
  ];
  const E5 = 659.25;
  const SIXTEENTH = 0.14;
  const RIFF_LENGTH = 16 * SIXTEENTH + 0.9; // riff + breath before repeating

  let ringLoopId = null;

  function scheduleRiff(startTime) {
    for (const [semis, pos] of RIFF) {
      const freq = E5 * Math.pow(2, semis / 12);
      marimbaNote(freq, startTime + pos * SIXTEENTH, 0.45, 0.22);
    }
  }

  function startRingtone() {
    if (!els.ringSound.checked || !audioCtx) return;
    stopRingtone();
    let next = audioCtx.currentTime + 0.05;
    scheduleRiff(next);
    next += RIFF_LENGTH;
    ringLoopId = setInterval(() => {
      // schedule the next riff a little ahead of time
      if (audioCtx.currentTime > next - RIFF_LENGTH / 2) {
        scheduleRiff(next);
        next += RIFF_LENGTH;
      }
    }, 200);
  }

  function stopRingtone() {
    if (ringLoopId !== null) {
      clearInterval(ringLoopId);
      ringLoopId = null;
    }
  }

  // DTMF tones so the in-call keypad sounds real.
  const DTMF = {
    "1": [697, 1209], "2": [697, 1336], "3": [697, 1477],
    "4": [770, 1209], "5": [770, 1336], "6": [770, 1477],
    "7": [852, 1209], "8": [852, 1336], "9": [852, 1477],
    "*": [941, 1209], "0": [941, 1336], "#": [941, 1477],
  };

  function playDtmf(key) {
    if (!audioCtx || !DTMF[key]) return;
    const now = audioCtx.currentTime;
    for (const f of DTMF[key]) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    }
  }

  // ---------- wake lock (keep screen on while armed; iOS 16.4+) ----------

  async function acquireWakeLock() {
    if (!("wakeLock" in navigator)) return;
    try {
      state.wakeLock = await navigator.wakeLock.request("screen");
    } catch (_) { /* denied or unsupported — nothing else we can do */ }
  }

  function releaseWakeLock() {
    if (state.wakeLock) {
      state.wakeLock.release().catch(() => {});
      state.wakeLock = null;
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (state.ringDueAt !== null) {
      acquireWakeLock();
      // If iOS froze our timer while backgrounded and the due time passed, ring now.
      if (Date.now() >= state.ringDueAt) ring();
    } else if (state.callStartedAt !== null) {
      acquireWakeLock();
    }
  });

  // ---------- arming / ringing ----------

  function arm() {
    ensureAudio();

    const custom = parseInt(els.customDelay.value, 10);
    const delay = Number.isFinite(custom) && custom > 0 ? custom : state.delaySeconds;

    saveSettings();

    els.incomingName.textContent = els.name.value.trim() || "Unknown";
    els.incomingSub.textContent = els.sub.value;
    els.incallName.textContent = els.name.value.trim() || "Unknown";

    state.ringDueAt = Date.now() + delay * 1000;
    state.ringTimerId = setTimeout(ring, delay * 1000);

    acquireWakeLock();
    show("idle");
  }

  function disarm() {
    if (state.ringTimerId !== null) clearTimeout(state.ringTimerId);
    state.ringTimerId = null;
    state.ringDueAt = null;
  }

  function ring() {
    disarm();
    startRingtone();
    show("incoming");
  }

  function cancelToSetup() {
    disarm();
    stopRingtone();
    stopCallTimer();
    releaseWakeLock();
    show("setup");
  }

  // ---------- in-call ----------

  function startCallTimer() {
    state.callStartedAt = Date.now();
    els.callTimer.textContent = "00:00";
    state.callTimerId = setInterval(() => {
      const s = Math.floor((Date.now() - state.callStartedAt) / 1000);
      const mm = String(Math.floor(s / 60)).padStart(2, "0");
      const ss = String(s % 60).padStart(2, "0");
      els.callTimer.textContent = `${mm}:${ss}`;
    }, 250);
  }

  function stopCallTimer() {
    if (state.callTimerId !== null) clearInterval(state.callTimerId);
    state.callTimerId = null;
    state.callStartedAt = null;
  }

  // ---------- idle-screen stealth gestures ----------
  // Triple-tap: ring immediately. Press-and-hold 2 s: cancel back to setup.

  let tapCount = 0;
  let tapTimer = null;
  let holdTimer = null;

  screens.idle.addEventListener("touchstart", (e) => {
    e.preventDefault();
    holdTimer = setTimeout(cancelToSetup, 2000);
    tapCount += 1;
    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => { tapCount = 0; }, 500);
    if (tapCount >= 3) {
      tapCount = 0;
      clearTimeout(holdTimer);
      ring();
    }
  }, { passive: false });

  screens.idle.addEventListener("touchend", () => clearTimeout(holdTimer));
  screens.idle.addEventListener("touchcancel", () => clearTimeout(holdTimer));

  // Mouse fallback for desktop testing.
  screens.idle.addEventListener("mousedown", () => { holdTimer = setTimeout(cancelToSetup, 2000); });
  screens.idle.addEventListener("mouseup", () => clearTimeout(holdTimer));
  screens.idle.addEventListener("dblclick", ring);

  // ---------- wire up setup ----------

  els.delayGrid.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-delay]");
    if (!btn) return;
    state.delaySeconds = Number(btn.dataset.delay);
    els.customDelay.value = "";
    for (const b of els.delayGrid.querySelectorAll("button")) {
      b.classList.toggle("selected", b === btn);
    }
  });

  els.customDelay.addEventListener("input", () => {
    const has = els.customDelay.value.trim() !== "";
    for (const b of els.delayGrid.querySelectorAll("button")) {
      b.classList.toggle("selected", !has && Number(b.dataset.delay) === state.delaySeconds);
    }
  });

  els.photo.addEventListener("change", () => {
    const file = els.photo.files && els.photo.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { setPhoto(reader.result); saveSettings(); };
    reader.readAsDataURL(file);
  });

  els.clearPhoto.addEventListener("click", () => {
    els.photo.value = "";
    setPhoto(null);
    saveSettings();
  });

  els.start.addEventListener("click", arm);

  // ---------- wire up incoming ----------

  els.accept.addEventListener("click", () => {
    stopRingtone();
    startCallTimer();
    show("incall");
  });

  els.decline.addEventListener("click", () => {
    stopRingtone();
    // Like a real declined call: screen just goes dark. Hold 2 s to get back to setup.
    show("idle");
  });

  // ---------- wire up in-call ----------

  for (const btn of [els.mute, els.speaker]) {
    btn.addEventListener("click", () => btn.classList.toggle("on"));
  }

  els.keypadBtn.addEventListener("click", () => {
    els.keypadDisplay.textContent = "";
    els.keypadSheet.hidden = false;
  });

  els.keypadHide.addEventListener("click", () => { els.keypadSheet.hidden = true; });

  els.keypadSheet.addEventListener("click", (e) => {
    const key = e.target.closest("button[data-key]");
    if (!key) return;
    playDtmf(key.dataset.key);
    if (els.keypadDisplay.textContent.length < 16) {
      els.keypadDisplay.textContent += key.dataset.key;
    }
  });

  els.end.addEventListener("click", () => {
    stopCallTimer();
    els.mute.classList.remove("on");
    els.speaker.classList.remove("on");
    els.keypadSheet.hidden = true;
    // Ending a call drops to a dark screen, like the phone going back to sleep.
    show("idle");
  });

  // ---------- misc hardening ----------

  // No pinch zoom / double-tap zoom / long-press callouts anywhere.
  document.addEventListener("gesturestart", (e) => e.preventDefault());
  document.addEventListener("contextmenu", (e) => e.preventDefault());

  // ---------- service worker ----------

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }

  loadSettings();
  show("setup");
})();
