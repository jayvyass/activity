/* =====================================================
   App — view router, event glue, lifecycle
   ===================================================== */
(() => {
  let currentRoute = 'home';
  let currentSnapshot = null; // last completed activity snapshot
  let mapInitDone = false;
  let holdTimer = null;
  let holdStart = 0;

  const views = document.querySelectorAll('[data-view]');

  function $(sel, root = document) { return root.querySelector(sel); }
  function $$(sel, root = document) { return [...root.querySelectorAll(sel)]; }

  // ============ ROUTING ============
  function goto(route, opts = {}) {
    if (currentRoute === 'tracker' && route !== 'tracker' && Tracker.getState().running && !opts.force) {
      const ok = confirm('Workout in progress. Discard it?');
      if (!ok) return;
      Tracker.stop();
    }

    currentRoute = route;
    views.forEach((v) => {
      v.hidden = v.dataset.view !== route;
    });
    // Update nav highlight
    $$('.nav-link, .bn-item').forEach(el => {
      el.classList.toggle('active', el.dataset.route === route);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    location.hash = route;

    if (route === 'home') refreshHomeStats();
    if (route === 'history') renderHistory();
    if (route === 'profile') loadProfile();
    if (route === 'tracker') prepareTracker();
    if (route === 'summary') prepareSummary();
  }

  function bindRoutes() {
    document.body.addEventListener('click', (e) => {
      const target = e.target.closest('[data-route]');
      if (!target) return;
      e.preventDefault();
      goto(target.dataset.route);
    });

    document.body.addEventListener('click', (e) => {
      const t = e.target.closest('[data-activity]');
      if (!t) return;
      const activity = t.dataset.activity;
      startWorkout(activity);
    });

    window.addEventListener('hashchange', () => {
      const r = (location.hash || '#home').replace('#', '');
      if (r !== currentRoute) goto(r);
    });

    const initial = (location.hash || '#home').replace('#', '');
    if (['home','start','tracker','summary','history','profile'].includes(initial)) {
      goto(initial);
    } else {
      goto('home');
    }
  }

  // ============ HOME ============
  function refreshHomeStats() {
    const totals = Storage.getTotals();
    const profile = Storage.getProfile();
    $('#homeStatActivities').textContent = totals.count;
    $('#homeStatDistance').textContent = Utils.formatDistance(totals.distance, profile.units);
    $('#homeStatCals').textContent = Math.round(totals.calories).toLocaleString();
  }

  // ============ START / WORKOUT BOOT ============
  function startWorkout(activity) {
    const profile = Storage.getProfile();
    const demo = $('#demoMode')?.checked || false;

    // Switch to tracker FIRST so map can initialize with proper container size
    goto('tracker');

    setTimeout(() => {
      MapView.init();
      MapView.reset();
      MapView.getMap().invalidateSize();

      Tracker.start({
        activity,
        demo,
        weight: profile.weight || 70,
      });

      $('#trackActivityName').textContent = Utils.activityTitle(activity);
    }, 80);
  }

  // ============ TRACKER ============
  function prepareTracker() {
    if (!mapInitDone) {
      // Lazy init when first visiting tracker
      mapInitDone = true;
    }
    setTimeout(() => {
      const m = MapView.getMap();
      if (m) m.invalidateSize();
    }, 100);
  }

  function bindTracker() {
    Tracker.on((type, payload, state) => {
      if (type === 'tick') {
        updateLiveStats(state);
      }
      if (type === 'fix') {
        // Update accuracy pill
        const acc = state.lastAccuracy;
        $('#accText').textContent = acc ? `±${Math.round(acc)}m` : '--';
        if (state.path.length > 0 && state.lastFix) {
          MapView.pushPoint(state.lastFix, state.activity);
        }
        updateLiveStats(state);
      }
      if (type === 'status') {
        $('#trackStatus').textContent = payload.message;
      }
      if (type === 'pause') {
        $('#btnPause').innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M8 5v14l11-7z" fill="currentColor"/></svg><span>Resume</span>';
      }
      if (type === 'resume') {
        $('#btnPause').innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg><span>Pause</span>';
      }
      if (type === 'lap') {
        toast('Lap recorded');
      }
    });

    $('#btnPause').addEventListener('click', () => {
      const s = Tracker.getState();
      if (!s.running) return;
      if (s.paused) Tracker.resume();
      else Tracker.pause();
    });

    $('#btnLap').addEventListener('click', () => Tracker.lap());

    // Hold-to-stop
    const stopBtn = $('#btnStop');
    const fill = stopBtn.querySelector('.hold-fill');
    const HOLD_MS = 900;
    let raf = null;

    function startHold(e) {
      e.preventDefault();
      if (!Tracker.getState().running) return;
      stopBtn.classList.add('holding');
      holdStart = performance.now();
      const tickHold = () => {
        const t = (performance.now() - holdStart) / HOLD_MS;
        if (t >= 1) {
          fill.style.width = '100%';
          finishWorkout();
          cancelHold();
          return;
        }
        fill.style.width = `${(t * 100).toFixed(1)}%`;
        raf = requestAnimationFrame(tickHold);
      };
      raf = requestAnimationFrame(tickHold);
    }
    function cancelHold() {
      stopBtn.classList.remove('holding');
      if (raf) cancelAnimationFrame(raf);
      fill.style.width = '0%';
    }
    stopBtn.addEventListener('mousedown', startHold);
    stopBtn.addEventListener('touchstart', startHold, { passive: false });
    stopBtn.addEventListener('mouseup', cancelHold);
    stopBtn.addEventListener('mouseleave', cancelHold);
    stopBtn.addEventListener('touchend', cancelHold);
    stopBtn.addEventListener('touchcancel', cancelHold);
  }

  function updateLiveStats(state) {
    const profile = Storage.getProfile();
    const units = profile.units || 'metric';

    $('#statDistance').textContent = Utils.formatDistance(state.distance, units);
    $('#statTime').textContent = Utils.formatTime(state.duration);
    $('#statCals').textContent = Math.round(state.calories).toLocaleString();

    if (state.activity === 'cycle') {
      const avgKmh = state.duration > 0 ? (state.distance / 1000) / (state.duration / 3600) : 0;
      $('#statPace').textContent = avgKmh.toFixed(1);
      $('#statPaceUnit').textContent = 'km/h';
    } else {
      const paceSec = state.distance > 0 ? state.duration / (state.distance / 1000) : 0;
      $('#statPace').textContent = Utils.formatPace(paceSec);
      $('#statPaceUnit').textContent = Utils.paceUnit(units);
    }
  }

  function finishWorkout() {
    const snap = Tracker.stop();
    if (snap.distance < 5 && snap.duration < 5) {
      toast('Activity too short — discarded');
      goto('home', { force: true });
      return;
    }
    currentSnapshot = snap;
    Storage.saveActivity(snap);
    goto('summary', { force: true });
  }

  // ============ SUMMARY ============
  function prepareSummary() {
    const snap = currentSnapshot || Storage.getActivities()[0];
    if (!snap) {
      goto('home', { force: true });
      return;
    }
    currentSnapshot = snap;
    const profile = Storage.getProfile();
    const units = profile.units || 'metric';

    // Render the canvas card (wait for fonts to ensure correct typography)
    const canvas = $('#shareCanvas');
    const renderFn = () => Share.render(canvas, snap, profile);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(renderFn);
    } else {
      renderFn();
    }

    // Fill text stats
    $('#sumDistance').textContent = Utils.formatDistance(snap.distance, units);
    $('#sumTime').textContent = Utils.formatTime(snap.duration);
    $('#sumCals').textContent = Math.round(snap.calories).toLocaleString();

    if (snap.activity === 'cycle') {
      const avgKmh = snap.duration > 0 ? (snap.distance / 1000) / (snap.duration / 3600) : 0;
      $('#sumPace').textContent = avgKmh.toFixed(1) + ' km/h';
    } else {
      const paceSec = snap.distance > 0 ? snap.duration / (snap.distance / 1000) : 0;
      $('#sumPace').textContent = Utils.formatPace(paceSec) + ' /km';
    }
    $('#sumSpeed').textContent = (snap.topSpeed * 3.6).toFixed(1);
    $('#sumElev').textContent = Math.round(snap.elevGain || 0);
  }

  function bindSummary() {
    $('#btnDownload').addEventListener('click', () => {
      const canvas = $('#shareCanvas');
      const fname = `pulse-${currentSnapshot.activity}-${new Date(currentSnapshot.startedAt).toISOString().slice(0,10)}.png`;
      Share.download(canvas, fname);
      toast('Saved! Map downloaded');
    });
    $('#btnDownloadGPX').addEventListener('click', () => {
      if (!currentSnapshot) return;
      Share.exportGPX(currentSnapshot);
      toast('GPX exported');
    });
  }

  // ============ HISTORY ============
  function renderHistory() {
    const list = Storage.getActivities();
    const root = $('#historyList');
    const empty = $('#historyEmpty');
    if (!list.length) {
      root.innerHTML = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    const profile = Storage.getProfile();
    const units = profile.units || 'metric';

    root.innerHTML = list.map((a) => {
      const dist = Utils.formatDistance(a.distance, units);
      const time = Utils.formatTime(a.duration);
      const date = Utils.friendlyDate(a.startedAt);
      const title = Utils.activityTitle(a.activity);
      return `
        <div class="hist-item" data-id="${a.id}">
          <div class="hist-thumb">
            <canvas data-thumb="${a.id}" width="168" height="168"></canvas>
          </div>
          <div class="hist-meta">
            <div class="hist-meta-top">
              <span class="hist-tag ${a.activity}">${a.activity}</span>
              <span class="hist-date">${date}</span>
            </div>
            <div class="hist-title">${title}</div>
            <div class="hist-stats">${dist} ${Utils.distanceUnit(units)} · ${time}</div>
          </div>
          <div class="hist-cals-wrap">
            <div class="hist-cals">${Math.round(a.calories).toLocaleString()}</div>
            <div class="hist-cals-label">kcal</div>
          </div>
        </div>`;
    }).join('');

    // Render thumbnails
    list.forEach((a) => {
      const c = root.querySelector(`canvas[data-thumb="${a.id}"]`);
      if (c) Share.renderThumb(c, a);
    });

    // Click to view
    root.querySelectorAll('.hist-item').forEach(el => {
      el.addEventListener('click', () => {
        const a = Storage.getActivity(el.dataset.id);
        if (!a) return;
        currentSnapshot = a;
        goto('summary');
      });
    });
  }

  // ============ PROFILE ============
  function loadProfile() {
    const p = Storage.getProfile();
    $('#profName').value = p.name || '';
    $('#profWeight').value = p.weight || '';
    $('#profHeight').value = p.height || '';
    $('#profAge').value = p.age || '';
    $('#profGender').value = p.gender || 'unspecified';
    $('#profUnits').value = p.units || 'metric';
  }

  function bindProfile() {
    $('#profileForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const profile = {
        name: $('#profName').value.trim(),
        weight: parseFloat($('#profWeight').value) || 70,
        height: parseFloat($('#profHeight').value) || 175,
        age: parseInt($('#profAge').value, 10) || null,
        gender: $('#profGender').value || 'unspecified',
        units: $('#profUnits').value,
      };
      Storage.saveProfile(profile);
      toast('Profile saved · calories now tuned to you');
    });
  }

  // ============ TOAST ============
  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  // ============ INIT ============
  function init() {
    bindRoutes();
    bindTracker();
    bindSummary();
    bindProfile();
    refreshHomeStats();

    // Register service worker for PWA
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }

    // Prevent back-button fail when in tracker
    window.addEventListener('beforeunload', (e) => {
      if (Tracker.getState().running) {
        e.preventDefault();
        e.returnValue = 'Workout in progress. Leave?';
      }
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
