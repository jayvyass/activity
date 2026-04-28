/* =====================================================
   Storage — LocalStorage wrapper
   ===================================================== */
const Storage = (() => {
  const KEY_ACTIVITIES = 'pulse:activities:v1';
  const KEY_PROFILE = 'pulse:profile:v1';

  const defaultProfile = {
    name: '',
    weight: 70,
    height: 175,
    age: null,
    gender: 'unspecified',
    units: 'metric',
  };

  function getProfile() {
    try {
      const raw = localStorage.getItem(KEY_PROFILE);
      if (!raw) return { ...defaultProfile };
      return { ...defaultProfile, ...JSON.parse(raw) };
    } catch (e) {
      return { ...defaultProfile };
    }
  }

  function saveProfile(p) {
    localStorage.setItem(KEY_PROFILE, JSON.stringify(p));
  }

  function getActivities() {
    try {
      const raw = localStorage.getItem(KEY_ACTIVITIES);
      if (!raw) return [];
      return JSON.parse(raw);
    } catch (e) {
      return [];
    }
  }

  function saveActivity(activity) {
    const all = getActivities();
    all.unshift(activity);
    localStorage.setItem(KEY_ACTIVITIES, JSON.stringify(all));
    return activity;
  }

  function deleteActivity(id) {
    const all = getActivities().filter((a) => a.id !== id);
    localStorage.setItem(KEY_ACTIVITIES, JSON.stringify(all));
  }

  function getActivity(id) {
    return getActivities().find((a) => a.id === id);
  }

  // Aggregate stats for home screen
  function getTotals() {
    const all = getActivities();
    return {
      count: all.length,
      distance: all.reduce((s, a) => s + (a.distance || 0), 0),
      calories: all.reduce((s, a) => s + (a.calories || 0), 0),
      duration: all.reduce((s, a) => s + (a.duration || 0), 0),
    };
  }

  return {
    getProfile,
    saveProfile,
    getActivities,
    saveActivity,
    deleteActivity,
    getActivity,
    getTotals,
  };
})();
