/* =====================================================
   Tracker — GPS / simulated GPS state machine
   ===================================================== */
const Tracker = (() => {
  let state = {
    activity: 'run',
    running: false,
    paused: false,
    demo: false,

    startedAt: 0,
    pausedAt: 0,
    totalPausedMs: 0,

    // Path = list of { lat, lng, t (ms), accuracy, speed }
    path: [],
    laps: [],

    distance: 0,    // meters
    duration: 0,    // seconds (live)
    calories: 0,
    topSpeed: 0,    // m/s
    elevGain: 0,    // meters (placeholder; needs altitude data)

    // last good fix
    lastFix: null,
    lastAccuracy: null,
  };

  let watchId = null;
  let demoTimer = null;
  let tickTimer = null;
  let weightKg = 70;
  const listeners = new Set();

  function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  function emit(type, payload) { listeners.forEach((fn) => fn(type, payload, state)); }

  // Exponentially-smoothed altitude to suppress GPS altitude noise (±10m typical)
  let smoothedAlt = null;
  let lastCountedAlt = null;
  const ALT_SMOOTH = 0.25;     // EMA factor (0..1, higher = more responsive)
  const ELEV_THRESHOLD = 3;    // meters of sustained climb required to count

  function reset() {
    state.path = [];
    state.laps = [];
    state.distance = 0;
    state.duration = 0;
    state.calories = 0;
    state.topSpeed = 0;
    state.elevGain = 0;
    state.startedAt = 0;
    state.pausedAt = 0;
    state.totalPausedMs = 0;
    state.lastFix = null;
    state.lastAccuracy = null;
    smoothedAlt = null;
    lastCountedAlt = null;
  }

  function start({ activity, demo, weight }) {
    reset();
    state.activity = activity || 'run';
    state.demo = !!demo;
    weightKg = weight || 70;
    state.running = true;
    state.paused = false;
    state.startedAt = Date.now();

    // Live timer
    tickTimer = setInterval(tick, 250);

    if (state.demo) {
      startDemo();
      emit('status', { status: 'demo', message: 'Demo mode running' });
    } else {
      startGPS();
    }
    emit('start');
  }

  function pause() {
    if (!state.running || state.paused) return;
    state.paused = true;
    state.pausedAt = Date.now();
    if (state.demo && demoTimer) {
      clearInterval(demoTimer); demoTimer = null;
    }
    emit('pause');
  }

  function resume() {
    if (!state.running || !state.paused) return;
    state.totalPausedMs += Date.now() - state.pausedAt;
    state.paused = false;
    state.pausedAt = 0;
    if (state.demo && !demoTimer) {
      demoTimer = setInterval(simulateStep, 1000);
    }
    emit('resume');
  }

  function stop() {
    state.running = false;
    state.paused = false;
    clearInterval(tickTimer); tickTimer = null;
    if (state.demo && demoTimer) { clearInterval(demoTimer); demoTimer = null; }
    if (watchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
    // Final tick to update duration
    tick();
    emit('stop');
    return getSnapshot();
  }

  function lap() {
    if (!state.running) return;
    state.laps.push({
      at: state.duration,
      distance: state.distance,
    });
    emit('lap');
  }

  function tick() {
    if (!state.running) return;
    if (state.paused) return;
    const now = Date.now();
    state.duration = Math.floor((now - state.startedAt - state.totalPausedMs) / 1000);
    state.calories = Utils.calculateCalories({
      activity: state.activity,
      distanceMeters: state.distance,
      durationSec: state.duration,
      weightKg,
      elevGainM: state.elevGain,
    });
    emit('tick');
  }

  // ============ GPS ============
  function startGPS() {
    if (!navigator.geolocation) {
      emit('status', { status: 'error', message: 'Geolocation not supported on this device' });
      return;
    }
    emit('status', { status: 'acquiring', message: 'Acquiring GPS…' });
    watchId = navigator.geolocation.watchPosition(onPosition, onPositionError, {
      enableHighAccuracy: true,
      maximumAge: 1000,
      timeout: 20000,
    });
  }

  function onPosition(pos) {
    if (!state.running || state.paused) return;
    const { latitude, longitude, accuracy, speed, altitude } = pos.coords;
    const fix = {
      lat: latitude,
      lng: longitude,
      t: pos.timestamp || Date.now(),
      accuracy: accuracy,
      speed: typeof speed === 'number' ? speed : null,
      alt: typeof altitude === 'number' ? altitude : null,
    };
    state.lastAccuracy = accuracy;

    // Reject very inaccurate fixes
    if (accuracy && accuracy > 50 && state.path.length > 0) {
      emit('fix', fix);
      return;
    }

    addFix(fix);
    emit('status', { status: 'tracking', message: 'Tracking' });
    emit('fix', fix);
  }

  function onPositionError(err) {
    let msg = 'GPS error';
    switch (err.code) {
      case err.PERMISSION_DENIED: msg = 'Location permission denied'; break;
      case err.POSITION_UNAVAILABLE: msg = 'GPS signal unavailable'; break;
      case err.TIMEOUT: msg = 'GPS timeout — keep trying…'; break;
    }
    emit('status', { status: 'error', message: msg });
  }

  function addFix(fix) {
    if (state.lastFix) {
      const d = Utils.haversine(state.lastFix, fix);
      // Movement floor: ignore tiny jitters under 2m unless we've moved
      if (d < 2 && state.path.length > 1) {
        // still update last seen but don't accumulate
        return;
      }
      state.distance += d;

      // Compute speed: prefer device speed, else derive
      let mps = fix.speed;
      if (!mps || mps < 0) {
        const dt = (fix.t - state.lastFix.t) / 1000;
        mps = dt > 0 ? d / dt : 0;
      }
      if (mps > state.topSpeed && mps < 35) state.topSpeed = mps; // sanity cap (35 m/s ≈ 126 km/h)

      // Elevation gain — smoothed to ignore GPS altitude noise.
      // We only count climbs that survive an EMA filter AND are > 3m above
      // the last counted high-water mark. This prevents drift.
      if (fix.alt != null) {
        smoothedAlt = smoothedAlt == null ? fix.alt : smoothedAlt + ALT_SMOOTH * (fix.alt - smoothedAlt);
        if (lastCountedAlt == null) {
          lastCountedAlt = smoothedAlt;
        } else if (smoothedAlt - lastCountedAlt >= ELEV_THRESHOLD) {
          state.elevGain += smoothedAlt - lastCountedAlt;
          lastCountedAlt = smoothedAlt;
        } else if (smoothedAlt < lastCountedAlt) {
          // Reset the high-water mark on descent
          lastCountedAlt = smoothedAlt;
        }
      }
    }
    state.path.push(fix);
    state.lastFix = fix;
  }

  // ============ DEMO MODE ============
  // Simulates a believable route around a starting location.
  let demoOrigin = null;
  let demoBearing = 0;
  let demoSpeedKmh = 0;
  function startDemo() {
    // Try to get rough position even in demo for realistic origin; else fallback
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          demoOrigin = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          beginDemo();
        },
        () => {
          // Fallback to a default city center
          demoOrigin = { lat: 28.6139, lng: 77.2090 }; // New Delhi
          beginDemo();
        },
        { timeout: 4000, enableHighAccuracy: false }
      );
    } else {
      demoOrigin = { lat: 28.6139, lng: 77.2090 };
      beginDemo();
    }
  }

  function beginDemo() {
    // Set base speed by activity
    demoSpeedKmh = ({ run: 10, walk: 5, cycle: 22 })[state.activity] || 8;
    demoBearing = Math.random() * Math.PI * 2;
    // Initial fix
    addFix({
      lat: demoOrigin.lat, lng: demoOrigin.lng, t: Date.now(),
      accuracy: 5, speed: demoSpeedKmh / 3.6, alt: 100,
    });
    state.lastAccuracy = 5;
    emit('fix', state.lastFix);
    emit('status', { status: 'tracking', message: 'Demo: simulating route' });
    demoTimer = setInterval(simulateStep, 1000);
  }

  function simulateStep() {
    if (!state.running || state.paused) return;
    // Update direction with smooth wander
    demoBearing += (Math.random() - 0.5) * 0.3;
    // Slight speed variation
    const variance = (Math.random() - 0.5) * 1.5;
    const kmh = Math.max(2, demoSpeedKmh + variance);
    const mps = kmh / 3.6;
    const dist = mps; // 1 second step
    // Convert dist to lat/lng delta
    const earthR = 6371000;
    const last = state.lastFix;
    const dLat = (dist * Math.cos(demoBearing)) / earthR;
    const dLng = (dist * Math.sin(demoBearing)) / (earthR * Math.cos((last.lat * Math.PI) / 180));
    const next = {
      lat: last.lat + (dLat * 180) / Math.PI,
      lng: last.lng + (dLng * 180) / Math.PI,
      t: Date.now(),
      accuracy: 5,
      speed: mps,
      alt: (last.alt || 100) + (Math.random() - 0.5) * 0.3,
    };
    addFix(next);
    emit('fix', next);
  }

  // ============ SNAPSHOT ============
  function getSnapshot() {
    return {
      id: Utils.uid(),
      activity: state.activity,
      startedAt: state.startedAt,
      endedAt: Date.now(),
      duration: state.duration,
      distance: state.distance,
      calories: state.calories,
      topSpeed: state.topSpeed,
      elevGain: state.elevGain,
      laps: [...state.laps],
      path: state.path.map(p => ({ lat: p.lat, lng: p.lng, t: p.t, alt: p.alt, speed: p.speed })),
    };
  }

  function getState() { return state; }

  return { start, pause, resume, stop, lap, on, getState, getSnapshot };
})();
