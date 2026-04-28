/* =====================================================
   Map — Leaflet display & live polyline
   ===================================================== */
const MapView = (() => {
  let map = null;
  let userMarker = null;
  let polyline = null;
  let glowLine = null;
  let accuracyCircle = null;
  let recentered = false;

  function init() {
    if (map) return map;

    map = L.map('map', {
      zoomControl: true,
      attributionControl: true,
      preferCanvas: true,
      worldCopyJump: true,
    }).setView([20, 0], 2);

    // Use CartoDB Voyager tiles — clean, neutral
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 19,
    }).addTo(map);

    return map;
  }

  function reset() {
    if (!map) return;
    if (polyline) { map.removeLayer(polyline); polyline = null; }
    if (glowLine) { map.removeLayer(glowLine); glowLine = null; }
    if (userMarker) { map.removeLayer(userMarker); userMarker = null; }
    if (accuracyCircle) { map.removeLayer(accuracyCircle); accuracyCircle = null; }
    recentered = false;
  }

  function ensurePolyline(activity) {
    const colors = Utils.activityColors(activity);
    if (!glowLine) {
      glowLine = L.polyline([], {
        color: colors[0],
        weight: 14,
        opacity: 0.25,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(map);
    }
    if (!polyline) {
      polyline = L.polyline([], {
        color: colors[1],
        weight: 5,
        opacity: 1,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(map);
    }
  }

  function ensureMarker(latlng) {
    if (!userMarker) {
      const icon = L.divIcon({
        className: '',
        html: '<div class="user-marker"></div>',
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      userMarker = L.marker(latlng, { icon }).addTo(map);
    } else {
      userMarker.setLatLng(latlng);
    }
  }

  function updateAccuracy(latlng, accuracy) {
    if (!latlng || !accuracy) return;
    if (!accuracyCircle) {
      accuracyCircle = L.circle(latlng, {
        radius: accuracy,
        color: '#ec4899',
        weight: 1,
        fillColor: '#ec4899',
        fillOpacity: 0.06,
      }).addTo(map);
    } else {
      accuracyCircle.setLatLng(latlng);
      accuracyCircle.setRadius(accuracy);
    }
  }

  function pushPoint(fix, activity) {
    if (!map) return;
    ensurePolyline(activity);
    const latlng = [fix.lat, fix.lng];
    polyline.addLatLng(latlng);
    glowLine.addLatLng(latlng);
    ensureMarker(latlng);
    updateAccuracy(latlng, fix.accuracy);
    if (!recentered) {
      map.setView(latlng, 17, { animate: true });
      recentered = true;
    } else {
      // Smooth pan if user is following
      map.panTo(latlng, { animate: true, duration: 0.6 });
    }
  }

  // Center on initial location even before a fix is added (e.g. demo mode)
  function center(latlng, zoom = 16) {
    if (map) map.setView(latlng, zoom);
  }

  // Fit to entire path (for finished workout)
  function fitToPath(path) {
    if (!map || !path || path.length < 2) return;
    const latlngs = path.map(p => [p.lat, p.lng]);
    map.fitBounds(latlngs, { padding: [40, 40] });
  }

  function getMap() { return map; }

  return { init, reset, pushPoint, center, fitToPath, getMap };
})();
