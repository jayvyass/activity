/* =====================================================
   Utilities — distance, calories, formatting
   ===================================================== */
const Utils = (() => {
  const EARTH_R = 6371000; // meters

  // Haversine: distance in meters between two lat/lng points
  function haversine(a, b) {
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_R * Math.asin(Math.sqrt(h));
  }

  // Format time mm:ss or h:mm:ss
  function formatTime(seconds) {
    seconds = Math.max(0, Math.floor(seconds));
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    const pad = (n) => String(n).padStart(2, '0');
    if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
    return `${pad(m)}:${pad(s)}`;
  }

  // Format pace as mm:ss per km (or per mi)
  function formatPace(secondsPerKm) {
    if (!isFinite(secondsPerKm) || secondsPerKm <= 0 || secondsPerKm > 60 * 60) return '--:--';
    const m = Math.floor(secondsPerKm / 60);
    const s = Math.floor(secondsPerKm % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  // Format speed (km/h)
  function formatSpeed(metersPerSec) {
    if (!isFinite(metersPerSec) || metersPerSec < 0) return '0.0';
    return (metersPerSec * 3.6).toFixed(1);
  }

  /* =====================================================
     CALORIE CALCULATION
     ---
     Returns NET calories (energy expended ABOVE resting metabolic rate),
     which is the metric reputable fitness apps report.
     ---
     - Run / Walk: ACSM (American College of Sports Medicine) metabolic
       equations using VO2 (ml/kg/min). These are the gold-standard
       equations validated for steady-state exercise on a treadmill or
       road, and they include grade/incline.
     - Cycle: MET-based with (MET - 1) for net energy. Cycling cost
       depends heavily on power output, which we can't measure without
       a power meter; speed-based MET is the next best thing.
     - Elevation gain adds extra cost: lifting body mass against gravity.
     ===================================================== */

  /**
   * @param {object} args
   * @param {'run'|'walk'|'cycle'} args.activity
   * @param {number} args.distanceMeters - total distance traveled
   * @param {number} args.durationSec    - moving time in seconds
   * @param {number} args.weightKg       - body weight in kg
   * @param {number} [args.elevGainM=0]  - cumulative elevation gain in meters
   * @returns {number} net calories burned
   */
  function calculateCalories({ activity, distanceMeters, durationSec, weightKg = 70, elevGainM = 0 }) {
    if (durationSec <= 0 || distanceMeters <= 0 || weightKg <= 0) return 0;
    const hours = durationSec / 3600;
    const speedKmh = (distanceMeters / 1000) / hours;

    let calories;
    if (activity === 'run' || activity === 'walk') {
      calories = caloriesACSM(activity, speedKmh, durationSec, weightKg, distanceMeters, elevGainM);
    } else if (activity === 'cycle') {
      const met = getMET('cycle', speedKmh);
      calories = Math.max(0, met - 1) * weightKg * hours;
    } else {
      const met = 4.0;
      calories = Math.max(0, met - 1) * weightKg * hours;
    }

    // Elevation cost: lifting body mass against gravity.
    // Mechanical work = m·g·h ≈ 9.81 J/kg/m. Human mechanical efficiency on
    // climbs ≈ 22%, so metabolic cost ≈ 9.81 / 0.22 ≈ 44.6 J/kg/m
    //                                ≈ 0.01066 kcal/kg/m.
    // Only add for run/walk; cycling MET tables already roll grade in.
    if ((activity === 'run' || activity === 'walk') && elevGainM > 0) {
      calories += 0.0107 * weightKg * elevGainM;
    }

    return Math.max(0, calories);
  }

  /**
   * ACSM metabolic equations.
   *   Walking (1.9 – 6.4 km/h): VO2 = 0.1·S + 1.8·S·G + 3.5
   *   Running (≥ 6.4 km/h):     VO2 = 0.2·S + 0.9·S·G + 3.5
   * where S = speed in m/min, G = fractional grade (0 if flat).
   * VO2 is in ml O2/kg/min. 1 L O2 ≈ 5 kcal (RER ~0.85), so:
   *   kcal/min = VO2 · weightKg · 5 / 1000
   * To return NET calories (above rest), subtract the resting term (3.5 ml/kg/min).
   */
  function caloriesACSM(activity, speedKmh, durationSec, weightKg, distanceMeters, elevGainM) {
    const speedMpm = speedKmh * 1000 / 60;     // meters per minute
    if (speedMpm < 1) return 0;

    // Avg grade over the activity (fractional). Capped at 0.15 (15%) to avoid
    // wild values from noisy GPS altitude.
    const grade = distanceMeters > 0 ? Math.min(0.15, Math.max(0, elevGainM / distanceMeters)) : 0;

    let vo2;
    if (activity === 'walk') {
      // ACSM walking equation - valid 1.9 to 6.4 km/h. We extrapolate gently
      // beyond that for "power walking" rather than fall off a cliff.
      vo2 = 0.1 * speedMpm + 1.8 * speedMpm * grade + 3.5;
    } else {
      // Running. ACSM formula valid ≥ 5 km/h on track / treadmill.
      // For running outdoors the grade coefficient is half that of walking.
      vo2 = 0.2 * speedMpm + 0.9 * speedMpm * grade + 3.5;
    }

    // NET VO2 = VO2 - resting (3.5)
    const vo2Net = Math.max(0, vo2 - 3.5);

    // ml O2 / kg / min  →  kcal / min
    //   1 L O2 ≈ 5 kcal (mixed-fuel RER), so kcal/min = vo2 * kg * 5 / 1000
    const kcalPerMin = (vo2Net * weightKg * 5) / 1000;
    return kcalPerMin * (durationSec / 60);
  }

  /**
   * MET tables from the Compendium of Physical Activities (Ainsworth et al.).
   * Used as fallback / for cycling. We return GROSS METs; callers handle
   * net conversion via (MET - 1).
   */
  function getMET(activity, speedKmh) {
    if (activity === 'walk') {
      if (speedKmh < 3.2) return 2.0;
      if (speedKmh < 4.0) return 2.8;
      if (speedKmh < 5.0) return 3.5;
      if (speedKmh < 5.6) return 4.3;
      if (speedKmh < 6.4) return 5.0;
      return 6.0;
    }
    if (activity === 'run') {
      if (speedKmh < 6.4) return 6.0;
      if (speedKmh < 8.0) return 8.3;
      if (speedKmh < 9.7) return 9.8;
      if (speedKmh < 11.3) return 11.0;
      if (speedKmh < 12.9) return 11.8;
      if (speedKmh < 14.5) return 12.8;
      if (speedKmh < 16.1) return 14.5;
      return 16.0;
    }
    if (activity === 'cycle') {
      if (speedKmh < 16) return 4.0;
      if (speedKmh < 19.3) return 6.8;
      if (speedKmh < 22.5) return 8.0;
      if (speedKmh < 25.7) return 10.0;
      if (speedKmh < 30.6) return 12.0;
      return 15.8;
    }
    return 4.0;
  }

  /**
   * Basal Metabolic Rate (Mifflin-St Jeor) — kcal/day at complete rest.
   * Used as context (e.g. "you burned X% of your daily resting energy").
   */
  function calcBMR({ weightKg, heightCm, age, gender }) {
    if (!weightKg || !heightCm || !age) return null;
    const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
    return gender === 'female' ? base - 161 : base + 5;
  }

  function formatDistance(meters, units = 'metric') {
    if (units === 'imperial') {
      const mi = meters / 1609.344;
      return mi.toFixed(2);
    }
    return (meters / 1000).toFixed(2);
  }

  function distanceUnit(units = 'metric') {
    return units === 'imperial' ? 'mi' : 'km';
  }

  function paceUnit(units = 'metric') {
    return units === 'imperial' ? '/mi' : '/km';
  }

  // Activity title for display
  function activityTitle(activity) {
    return { run: 'Morning Run', walk: 'Walk', cycle: 'Bike Ride' }[activity] || 'Activity';
  }

  // Activity color (for canvas card)
  function activityColors(activity) {
    if (activity === 'run')   return ['#f43f5e', '#fb923c'];
    if (activity === 'walk')  return ['#22d3ee', '#818cf8'];
    if (activity === 'cycle') return ['#a3e635', '#14b8a6'];
    return ['#8b5cf6', '#ec4899'];
  }

  // Friendly date formatting (today / yesterday / Mon DD)
  function friendlyDate(ts) {
    const d = new Date(ts);
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    const yest = new Date(now); yest.setDate(now.getDate() - 1);
    if (sameDay) return `Today, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    if (d.toDateString() === yest.toDateString()) return `Yesterday, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }

  // Generate UUID-ish
  function uid() {
    return 'a' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  // Linear interpolation between two coords
  function lerpCoord(a, b, t) {
    return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
  }

  return {
    haversine,
    formatTime,
    formatPace,
    formatSpeed,
    formatDistance,
    distanceUnit,
    paceUnit,
    calculateCalories,
    caloriesACSM,
    getMET,
    calcBMR,
    activityTitle,
    activityColors,
    friendlyDate,
    uid,
    lerpCoord
  };
})();
