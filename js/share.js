/* =====================================================
   Share — Canvas-rendered downloadable summary card
   Renders a beautiful 1080x1350 (Instagram portrait) image
   with route polyline + stats overlay.
   ===================================================== */
const Share = (() => {

  /**
   * Render the shareable card to a canvas.
   * @param {HTMLCanvasElement} canvas - target canvas (sized 1080x1350)
   * @param {object} activity - { activity, distance, duration, calories, topSpeed, elevGain, path, startedAt }
   * @param {object} profile - user profile for units / name
   */
  function render(canvas, activity, profile) {
    const W = canvas.width;
    const H = canvas.height;
    const ctx = canvas.getContext('2d');

    // Clear
    ctx.clearRect(0, 0, W, H);

    drawBackground(ctx, W, H, activity.activity);
    drawRoute(ctx, W, H, activity);
    drawHeader(ctx, W, H, activity, profile);
    drawStats(ctx, W, H, activity, profile);
    drawWatermark(ctx, W, H);
  }

  // ---------- BACKGROUND ----------
  function drawBackground(ctx, W, H, activity) {
    // Base dark
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#0a0817');
    grad.addColorStop(1, '#1a1235');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Activity-tinted radial blobs
    const colors = Utils.activityColors(activity);

    radial(ctx, W * 0.15, H * 0.15, 700, hexA(colors[0], 0.35), 'transparent');
    radial(ctx, W * 0.85, H * 0.85, 800, hexA(colors[1], 0.30), 'transparent');
    radial(ctx, W * 0.5, H * 0.4, 900, hexA('#8b5cf6', 0.18), 'transparent');

    // Grain
    grain(ctx, W, H);
  }

  function radial(ctx, x, y, r, c1, c2) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }

  function grain(ctx, W, H) {
    const img = ctx.getImageData(0, 0, W, H);
    const data = img.data;
    for (let i = 0; i < data.length; i += 4) {
      const n = (Math.random() - 0.5) * 16;
      data[i] = clamp(data[i] + n);
      data[i + 1] = clamp(data[i + 1] + n);
      data[i + 2] = clamp(data[i + 2] + n);
    }
    ctx.putImageData(img, 0, 0);
  }

  function clamp(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }

  function hexA(hex, a) {
    const h = hex.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${a})`;
  }

  // ---------- ROUTE POLYLINE ----------
  // Draws the GPS path projected to fit the middle area of the card.
  function drawRoute(ctx, W, H, activity) {
    const path = activity.path || [];
    if (path.length < 2) {
      // No route — draw a "no route" placeholder
      drawNoRoute(ctx, W, H);
      return;
    }

    // Bounding box
    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    for (const p of path) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    }
    const latRange = Math.max(maxLat - minLat, 1e-6);
    const lngRange = Math.max(maxLng - minLng, 1e-6);

    // Drawing area for route - centered, large, leaving room for header + stats
    const padX = 110;
    const padTop = 280;
    const padBottom = 540;
    const areaW = W - padX * 2;
    const areaH = H - padTop - padBottom;

    // Maintain aspect ratio (mercator simplification: account for cos(lat))
    const meanLat = (minLat + maxLat) / 2;
    const lngScale = Math.cos((meanLat * Math.PI) / 180);
    const effLngRange = lngRange * lngScale;

    const aspectData = effLngRange / latRange;
    const aspectArea = areaW / areaH;

    let mapW, mapH;
    if (aspectData > aspectArea) {
      mapW = areaW;
      mapH = areaW / aspectData;
    } else {
      mapH = areaH;
      mapW = areaH * aspectData;
    }
    const offsetX = padX + (areaW - mapW) / 2;
    const offsetY = padTop + (areaH - mapH) / 2;

    function project(p) {
      const x = offsetX + ((p.lng - minLng) * lngScale / effLngRange) * mapW;
      const y = offsetY + (1 - (p.lat - minLat) / latRange) * mapH;
      return [x, y];
    }

    // Draw glow
    const colors = Utils.activityColors(activity.activity);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Outer glow halo
    ctx.shadowColor = colors[0];
    ctx.shadowBlur = 40;
    ctx.strokeStyle = hexA(colors[0], 0.4);
    ctx.lineWidth = 22;
    strokePath(ctx, path, project);

    // Mid glow
    ctx.shadowBlur = 16;
    ctx.strokeStyle = hexA(colors[1], 0.7);
    ctx.lineWidth = 12;
    strokePath(ctx, path, project);

    // Crisp top line with gradient along path
    ctx.shadowBlur = 0;
    const grad = ctx.createLinearGradient(offsetX, offsetY, offsetX + mapW, offsetY + mapH);
    grad.addColorStop(0, colors[0]);
    grad.addColorStop(1, colors[1]);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 6;
    strokePath(ctx, path, project);

    // Start dot (green-ish)
    const start = project(path[0]);
    fillDot(ctx, start[0], start[1], 16, '#a3e635', 'rgba(163,230,53,0.4)');

    // End dot (pink)
    const end = project(path[path.length - 1]);
    fillDot(ctx, end[0], end[1], 18, '#ec4899', 'rgba(236,72,153,0.5)');

    // Add labels for start/finish
    ctx.font = '600 22px Inter, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.textBaseline = 'middle';
    ctx.fillText('START', start[0] + 22, start[1]);
    ctx.textAlign = 'right';
    ctx.fillText('FINISH', end[0] - 22, end[1]);
    ctx.textAlign = 'left';
  }

  function strokePath(ctx, path, project) {
    ctx.beginPath();
    for (let i = 0; i < path.length; i++) {
      const [x, y] = project(path[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function fillDot(ctx, x, y, r, fill, glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 24;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    // White ring
    ctx.shadowBlur = 0;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'white';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawNoRoute(ctx, W, H) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '500 28px Inter';
    ctx.textAlign = 'center';
    ctx.fillText('No GPS route recorded', W / 2, H / 2);
    ctx.restore();
  }

  // ---------- HEADER ----------
  function drawHeader(ctx, W, H, activity, profile) {
    // Brand mark + activity tag
    ctx.save();

    // Brand mark
    ctx.fillStyle = '#fff';
    ctx.font = '800 44px Bricolage Grotesque, Inter';
    ctx.textBaseline = 'top';
    ctx.fillText('PULSE', 80, 80);

    // Top right: date
    const date = new Date(activity.startedAt);
    const dateStr = date.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
    ctx.font = '500 22px Inter';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.textAlign = 'right';
    ctx.fillText(dateStr.toUpperCase(), W - 80, 92);
    ctx.textAlign = 'left';

    // Activity title
    const title = Utils.activityTitle(activity.activity);
    ctx.font = '800 64px Bricolage Grotesque, Inter';
    ctx.fillStyle = '#fff';
    ctx.fillText(title, 80, 150);

    // Activity pill
    const tag = activity.activity.toUpperCase();
    drawPill(ctx, 80, 230, tag, Utils.activityColors(activity.activity));

    ctx.restore();
  }

  function drawPill(ctx, x, y, text, [c1, c2]) {
    ctx.save();
    ctx.font = '700 22px Inter';
    const textW = ctx.measureText(text).width;
    const padX = 18, padY = 10;
    const w = textW + padX * 2, h = 40;
    const grad = ctx.createLinearGradient(x, y, x + w, y);
    grad.addColorStop(0, c1);
    grad.addColorStop(1, c2);
    ctx.fillStyle = grad;
    roundRect(ctx, x, y, w, h, 999);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + padX, y + h / 2 + 1);
    ctx.restore();
  }

  // ---------- STATS ----------
  function drawStats(ctx, W, H, activity, profile) {
    const units = (profile && profile.units) || 'metric';
    const distStr = Utils.formatDistance(activity.distance, units);
    const distUnit = Utils.distanceUnit(units);
    const timeStr = Utils.formatTime(activity.duration);
    const calStr = Math.round(activity.calories).toString();

    // Pace or speed
    let secondaryLabel, secondaryValue, secondaryUnit;
    if (activity.activity === 'cycle') {
      secondaryLabel = 'Avg Speed';
      const avgKmh = activity.duration > 0 ? (activity.distance / 1000) / (activity.duration / 3600) : 0;
      secondaryValue = avgKmh.toFixed(1);
      secondaryUnit = 'km/h';
    } else {
      secondaryLabel = 'Avg Pace';
      const paceSec = activity.distance > 0 ? activity.duration / (activity.distance / 1000) : 0;
      secondaryValue = Utils.formatPace(paceSec);
      secondaryUnit = '/km';
    }

    // Stat block area (bottom panel)
    const blockY = H - 460;
    const blockH = 380;

    // Panel background (translucent dark gradient)
    ctx.save();
    const panelGrad = ctx.createLinearGradient(0, blockY, 0, blockY + blockH);
    panelGrad.addColorStop(0, 'rgba(7,6,15,0.0)');
    panelGrad.addColorStop(0.4, 'rgba(7,6,15,0.85)');
    panelGrad.addColorStop(1, 'rgba(7,6,15,1)');
    ctx.fillStyle = panelGrad;
    ctx.fillRect(0, blockY, W, blockH + 20);
    ctx.restore();

    // Big distance hero
    const heroY = H - 380;
    ctx.save();
    ctx.font = '500 24px Inter';
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText('DISTANCE', 80, heroY);

    // Distance number with gradient fill
    ctx.font = '800 180px Bricolage Grotesque, Inter';
    ctx.textBaseline = 'top';
    const numGrad = ctx.createLinearGradient(80, heroY, W - 80, heroY);
    const colors = Utils.activityColors(activity.activity);
    numGrad.addColorStop(0, colors[0]);
    numGrad.addColorStop(1, colors[1]);
    ctx.fillStyle = numGrad;
    ctx.fillText(distStr, 80, heroY + 30);

    // Unit label
    const distW = ctx.measureText(distStr).width;
    ctx.font = '700 48px Inter';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(distUnit, 80 + distW + 18, heroY + 130);
    ctx.restore();

    // Three stat columns
    const statY = H - 150;
    const colW = (W - 160) / 3;
    drawStatCol(ctx, 80 + colW * 0, statY, colW, 'TIME', timeStr, '');
    drawStatCol(ctx, 80 + colW * 1, statY, colW, 'CALORIES', calStr, 'kcal');
    drawStatCol(ctx, 80 + colW * 2, statY, colW, secondaryLabel.toUpperCase(), secondaryValue, secondaryUnit);

    // Divider lines
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(80 + colW, statY - 8);
    ctx.lineTo(80 + colW, statY + 90);
    ctx.moveTo(80 + colW * 2, statY - 8);
    ctx.lineTo(80 + colW * 2, statY + 90);
    ctx.stroke();
    ctx.restore();
  }

  function drawStatCol(ctx, x, y, w, label, value, unit) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '600 18px Inter';
    ctx.textBaseline = 'top';
    ctx.fillText(label, x + 16, y);

    ctx.fillStyle = '#fff';
    ctx.font = '800 60px Bricolage Grotesque, Inter';
    ctx.fillText(value, x + 16, y + 28);

    if (unit) {
      const valW = ctx.measureText(value).width;
      ctx.font = '600 22px Inter';
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillText(unit, x + 16 + valW + 8, y + 64);
    }
    ctx.restore();
  }

  // ---------- WATERMARK ----------
  function drawWatermark(ctx, W, H) {
    ctx.save();
    ctx.font = '500 18px Inter';
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.textAlign = 'center';
    ctx.fillText('made with PULSE · pulse.app', W / 2, H - 38);
    ctx.restore();
  }

  // ---------- HELPERS ----------
  function roundRect(ctx, x, y, w, h, r) {
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  // ---------- DOWNLOAD ----------
  function download(canvas, filename) {
    const name = filename || `pulse-workout-${Date.now()}.png`;
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => {
        if (!blob) return downloadDataURL(canvas, name);
        const url = URL.createObjectURL(blob);
        triggerDownload(url, name);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, 'image/png', 0.95);
    } else {
      downloadDataURL(canvas, name);
    }
  }

  function downloadDataURL(canvas, name) {
    const url = canvas.toDataURL('image/png');
    triggerDownload(url, name);
  }

  function triggerDownload(url, name) {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 0);
  }

  // ---------- THUMBNAIL (for history list) ----------
  function renderThumb(canvas, activity) {
    const W = canvas.width;
    const H = canvas.height;
    const ctx = canvas.getContext('2d');
    const colors = Utils.activityColors(activity.activity);

    // bg
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, hexA(colors[0], 0.35));
    bg.addColorStop(1, hexA(colors[1], 0.35));
    ctx.fillStyle = '#0c0a1f';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const path = activity.path || [];
    if (path.length < 2) return;

    // bbox
    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    for (const p of path) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    }
    const latRange = Math.max(maxLat - minLat, 1e-6);
    const lngRange = Math.max(maxLng - minLng, 1e-6);
    const meanLat = (minLat + maxLat) / 2;
    const lngScale = Math.cos((meanLat * Math.PI) / 180);
    const effLngRange = lngRange * lngScale;

    const pad = 12;
    const areaW = W - pad * 2;
    const areaH = H - pad * 2;
    const aspectData = effLngRange / latRange;
    const aspectArea = areaW / areaH;
    let mapW, mapH;
    if (aspectData > aspectArea) { mapW = areaW; mapH = areaW / aspectData; }
    else { mapH = areaH; mapW = areaH * aspectData; }
    const ox = pad + (areaW - mapW) / 2;
    const oy = pad + (areaH - mapH) / 2;
    const project = (p) => [
      ox + ((p.lng - minLng) * lngScale / effLngRange) * mapW,
      oy + (1 - (p.lat - minLat) / latRange) * mapH
    ];

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // glow
    ctx.shadowColor = colors[0];
    ctx.shadowBlur = 8;
    ctx.strokeStyle = colors[1];
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < path.length; i++) {
      const [x, y] = project(path[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // ---------- GPX EXPORT ----------
  function exportGPX(activity) {
    const path = activity.path || [];
    const date = new Date(activity.startedAt).toISOString();
    const title = Utils.activityTitle(activity.activity);
    const points = path.map((p) => {
      const time = new Date(p.t).toISOString();
      const ele = p.alt != null ? `<ele>${p.alt.toFixed(1)}</ele>` : '';
      return `      <trkpt lat="${p.lat}" lon="${p.lng}">${ele}<time>${time}</time></trkpt>`;
    }).join('\n');

    const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="PULSE" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${title}</name>
    <time>${date}</time>
  </metadata>
  <trk>
    <name>${title}</name>
    <type>${activity.activity}</type>
    <trkseg>
${points}
    </trkseg>
  </trk>
</gpx>`;

    const blob = new Blob([gpx], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pulse-${activity.activity}-${activity.startedAt}.gpx`;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => { URL.revokeObjectURL(url); link.remove(); }, 0);
  }

  return { render, renderThumb, download, exportGPX };
})();
