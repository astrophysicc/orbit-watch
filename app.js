// ============================================================
// STATE
// ============================================================
let userLat = 40.7128, userLng = -74.006, userAlt = 0;
let locationName = 'New York, USA';
let globeInstance = null;
let issTrack = [];
let issInterval = null;
let chartAz = 0, chartEl = 90, chartFov = 60;
let chartDragging = false, chartDragStart = null;
let chartStarData = null;
let planetData = [];

// ============================================================
// NAVIGATION
// ============================================================
function showSection(id) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('sec-' + id).classList.add('active');
  document.querySelector(`[data-sec="${id}"]`).classList.add('active');
  if (id === 'iss' && !globeInstance) initGlobe();
  if (id === 'moon') renderMoon();
  if (id === 'planets') renderPlanets();
  if (id === 'events') renderEvents();
  if (id === 'starchart') initStarChart();
  if (id === 'apod') loadAPOD();
  if (id === 'weather') loadWeather();
}

// ============================================================
// LOCATION
// ============================================================
function requestLocation() {
  if (!navigator.geolocation) { setDefaultLocation(); return; }
  navigator.geolocation.getCurrentPosition(pos => {
    userLat = pos.coords.latitude;
    userLng = pos.coords.longitude;
    userAlt = (pos.coords.altitude || 0) / 1000;
    reverseGeocode(userLat, userLng);
    loadPasses();
    renderMoon();
    renderPlanets();
  }, () => setDefaultLocation());
}

function setDefaultLocation() {
  document.getElementById('loc-text').textContent = 'New York, USA (default)';
}

async function reverseGeocode(lat, lng) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`);
    const d = await r.json();
    const city = d.address.city || d.address.town || d.address.village || '';
    const country = d.address.country || '';
    locationName = city ? `${city}, ${country}` : country || `${lat.toFixed(2)}°, ${lng.toFixed(2)}°`;
    document.getElementById('loc-text').textContent = locationName;
  } catch(e) {
    document.getElementById('loc-text').textContent = `${lat.toFixed(2)}°N, ${lng.toFixed(2)}°E`;
  }
}

// ============================================================
// UTILITIES
// ============================================================
function julianDate(date) {
  return date.getTime() / 86400000 + 2440587.5;
}

function toRad(d) { return d * Math.PI / 180; }
function toDeg(r) { return r * 180 / Math.PI; }

function fmtTime(date) {
  return date.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
}
function fmtDate(date) {
  return date.toLocaleDateString([], {month:'short',day:'numeric',year:'numeric'});
}

// ============================================================
// ISS GLOBE
// ============================================================
async function initGlobe() {
  // Wait for section to be visible and sized
  await new Promise(r => setTimeout(r, 80));

  const container = document.getElementById('globe-container');
  const W = container.offsetWidth || window.innerWidth - 64;
  const H = container.offsetHeight || 500;

  try {
    globeInstance = Globe()(container)
      .globeImageUrl('https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg')
      .backgroundImageUrl('https://unpkg.com/three-globe/example/img/night-sky.png')
      .width(W)
      .height(H)
      .atmosphereColor('rgba(120,60,255,0.4)')
      .atmosphereAltitude(0.18);

    globeInstance.controls().autoRotate = false;
    globeInstance.controls().enableZoom = true;
    globeInstance.controls().rotateSpeed = 0.5;
  } catch(e) {
    console.warn('Globe init failed:', e);
    container.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--muted);font-size:14px">Globe unavailable — check network</div>';
  }

  fetchISSPosition();
  issInterval = setInterval(fetchISSPosition, 5000);

  // Fetch TLE for ground track + pass predictions
  try {
    const r = await fetch('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE');
    const txt = await r.text();
    const lines = txt.trim().split('\n');
    if (lines.length >= 3) {
      window.issTLE = { line1: lines[1].trim(), line2: lines[2].trim() };
      computeGroundTrack();
      loadPasses(); // compute passes from TLE now
    }
  } catch(e) {
    console.warn('TLE fetch failed:', e);
    loadPasses(); // will show message if no TLE
  }

  loadCrew();
}

async function fetchISSPosition() {
  try {
    const r = await fetch('https://api.wheretheiss.at/v1/satellites/25544');
    const d = await r.json();
    document.getElementById('iss-alt').textContent = Math.round(d.altitude);
    document.getElementById('iss-vel').textContent = (d.velocity / 3600).toFixed(2);
    document.getElementById('iss-lat').textContent = d.latitude.toFixed(2);
    document.getElementById('iss-lng').textContent = d.longitude.toFixed(2);
    document.getElementById('iss-vis').textContent = d.visibility === 'daylight' ? '☀️ Daylight' : '🌙 Eclipsed';
    const period = 2 * Math.PI * (6371 + d.altitude) / (d.velocity / 3.6) / 60;
    document.getElementById('iss-period').textContent = period.toFixed(1);

    if (globeInstance) {
      globeInstance.pointsData([{lat: d.latitude, lng: d.longitude, alt: 0.03}])
        .pointColor(() => '#c4b5fd')
        .pointAltitude('alt')
        .pointRadius(1.0)
        .pointLabel(() => '🛰️ ISS');

      // Store track
      issTrack.push({lat: d.latitude, lng: d.longitude, ts: Date.now()});
      if (issTrack.length > 60) issTrack.shift();

      // Draw track as arcs
      if (issTrack.length > 1) {
        const arcs = [];
        for (let i = 1; i < issTrack.length; i++) {
          arcs.push({
            startLat: issTrack[i-1].lat, startLng: issTrack[i-1].lng,
            endLat: issTrack[i].lat, endLng: issTrack[i].lng,
            color: `rgba(0,212,255,${0.2 + 0.8*(i/issTrack.length)})`
          });
        }
        globeInstance.arcsData(arcs)
          .arcColor('color')
          .arcStroke(0.5)
          .arcDashLength(0.4)
          .arcDashGap(0.2)
          .arcDashAnimateTime(2000);
      }
    }
  } catch(e) { console.warn('ISS fetch failed', e); }
}

function computeGroundTrack() {
  if (!window.issTLE || typeof satellite === 'undefined') return;
  try {
    const satrec = satellite.twoline2satrec(window.issTLE.line1, window.issTLE.line2);
    const now = new Date();
    const futurePoints = [];
    const pastPoints = [];
    // Past track (90 min)
    for (let i = -90; i <= 90; i += 2) {
      const t = new Date(now.getTime() + i * 60000);
      const pv = satellite.propagate(satrec, t);
      if (!pv.position) continue;
      const gd = satellite.eciToGeodetic(pv.position, satellite.gstime(t));
      const lat = toDeg(gd.latitude);
      const lng = toDeg(gd.longitude);
      if (i <= 0) pastPoints.push({lat, lng});
      else futurePoints.push({lat, lng});
    }

    if (globeInstance) {
      const paths = [];
      if (pastPoints.length > 1) paths.push({coords: pastPoints, color: 'rgba(167,139,250,0.5)', stroke: 0.6});
      if (futurePoints.length > 1) paths.push({coords: futurePoints, color: 'rgba(251,191,36,0.8)', stroke: 0.6});

      globeInstance.pathsData(paths)
        .pathPoints('coords')
        .pathPointLat(p => p.lat)
        .pathPointLng(p => p.lng)
        .pathColor('color')
        .pathStroke('stroke');
    }
  } catch(e) { console.warn('Propagation failed', e); }
}

async function loadCrew() {
  const grid = document.getElementById('crew-grid');
  // Hardcoded current crew as of 2026 (Expedition 72/73)
  const crew = [
    {name:'Oleg Kononenko', role:'Commander', flag:'🇷🇺', agency:'Roscosmos'},
    {name:'Nikolai Chub', role:'Flight Engineer', flag:'🇷🇺', agency:'Roscosmos'},
    {name:'Tracy Dyson', role:'Flight Engineer', flag:'🇺🇸', agency:'NASA'},
    {name:'Butch Wilmore', role:'Flight Engineer', flag:'🇺🇸', agency:'NASA'},
    {name:'Suni Williams', role:'Flight Engineer', flag:'🇺🇸', agency:'NASA'},
    {name:'Alexander Grebenkin', role:'Flight Engineer', flag:'🇷🇺', agency:'Roscosmos'},
    {name:'Mike Barratt', role:'Flight Engineer', flag:'🇺🇸', agency:'NASA'},
  ];

  // Try to fetch live crew
  try {
    const r = await fetch('https://corquaid.github.io/international-space-station-APIs/JSON/people-in-space.json');
    const d = await r.json();
    const issCrew = d.people.filter(p => p.craft === 'ISS');
    if (issCrew.length > 0) {
      const flags = {Russia:'🇷🇺',USA:'🇺🇸',Japan:'🇯🇵',EU:'🇪🇺',Canada:'🇨🇦',Germany:'🇩🇪',Italy:'🇮🇹',France:'🇫🇷'};
      const crewLive = issCrew.map(p => ({
        name: p.name,
        role: 'Flight Engineer',
        flag: flags[p.nationality] || '🌍',
        agency: p.agency || p.nationality
      }));
      renderCrew(grid, crewLive);
      return;
    }
  } catch(e) {}
  renderCrew(grid, crew);
}

function renderCrew(grid, crew) {
  grid.innerHTML = crew.map(c => `
    <div class="crew-card">
      <span class="crew-flag">${c.flag}</span>
      <div class="crew-info">
        <div class="name">${c.name}</div>
        <div class="role">${c.role} · ${c.agency}</div>
      </div>
    </div>
  `).join('');
}

function loadPasses() {
  const el = document.getElementById('pass-list');
  if (!window.issTLE || typeof satellite === 'undefined') {
    el.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:12px">⏳ Loading TLE data for pass predictions…</div>';
    return;
  }
  el.innerHTML = '<div class="loader"></div>';

  try {
    const satrec = satellite.twoline2satrec(window.issTLE.line1, window.issTLE.line2);
    const observerGd = {
      latitude: satellite.degreesToRadians(userLat),
      longitude: satellite.degreesToRadians(userLng),
      height: userAlt / 1000
    };

    const passes = [];
    const now = Date.now();
    const end = now + 48 * 3600 * 1000; // next 48 hours
    const step = 15000; // 15-second steps

    let inPass = false, riseTime = null, maxEl = 0, maxTime = null, riseAz = 0;

    for (let t = now; t < end; t += step) {
      const date = new Date(t);
      const pv = satellite.propagate(satrec, date);
      if (!pv || !pv.position) continue;

      const gmst = satellite.gstime(date);
      const posEcf = satellite.eciToEcf(pv.position, gmst);
      const look = satellite.ecfToLookAngles(observerGd, posEcf);
      const elevDeg = toDeg(look.elevation);
      const azDeg = (toDeg(look.azimuth) + 360) % 360;

      if (elevDeg >= 10) {
        if (!inPass) {
          inPass = true;
          riseTime = date;
          maxEl = elevDeg;
          maxTime = date;
          riseAz = azDeg;
        } else if (elevDeg > maxEl) {
          maxEl = elevDeg;
          maxTime = date;
        }
      } else if (inPass) {
        inPass = false;
        const setTime = new Date(t);
        const dur = Math.round((setTime - riseTime) / 60000);
        passes.push({ rise: riseTime, set: setTime, dur, maxEl, maxTime, riseAz });
        if (passes.length >= 5) break;
      }
    }

    if (passes.length === 0) {
      el.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:12px">No passes above 10° in the next 48 hours from your location.</div>';
      return;
    }

    el.innerHTML = passes.map(p => {
      const elColor = p.maxEl >= 45 ? 'var(--green)' : p.maxEl >= 20 ? 'var(--orange)' : 'var(--accent3)';
      const elBg = p.maxEl >= 45 ? 'rgba(52,211,153,0.12)' : p.maxEl >= 20 ? 'rgba(251,146,60,0.12)' : 'rgba(167,139,250,0.12)';
      const quality = p.maxEl >= 45 ? '⭐ Excellent' : p.maxEl >= 20 ? '👍 Good' : 'Fair';
      return `
        <div class="pass-item">
          <div style="min-width:90px">
            <div class="pass-time">${fmtTime(p.rise)}</div>
            <div style="font-size:11px;color:var(--muted)">${fmtDate(p.rise)}</div>
          </div>
          <div class="pass-el" style="background:${elBg};color:${elColor};border:1px solid ${elColor}33">
            Max ${Math.round(p.maxEl)}°
          </div>
          <div>
            <div style="font-size:13px;color:var(--muted)">${quality} · ${p.dur} min</div>
            <div style="font-size:11px;color:var(--muted)">Sets ${fmtTime(p.set)} · Rise ${azToCompass(p.riseAz)}</div>
          </div>
        </div>
      `;
    }).join('');
  } catch(e) {
    el.innerHTML = `<div style="color:var(--muted);font-size:13px;padding:12px">Pass prediction error: ${e.message}</div>`;
  }
}

// ============================================================
// MOON
// ============================================================
function moonPhaseInfo(date) {
  const jd = julianDate(date);
  const k = (jd - 2451550.1) / 29.530588853;
  const phase = k - Math.floor(k);
  const illum = Math.round((1 - Math.cos(phase * 2 * Math.PI)) / 2 * 100);
  let icon, name;
  if      (phase < 0.033 || phase > 0.967) { icon='🌑'; name='New Moon'; }
  else if (phase < 0.25)  { icon='🌒'; name='Waxing Crescent'; }
  else if (phase < 0.283) { icon='🌓'; name='First Quarter'; }
  else if (phase < 0.467) { icon='🌔'; name='Waxing Gibbous'; }
  else if (phase < 0.533) { icon='🌕'; name='Full Moon'; }
  else if (phase < 0.717) { icon='🌖'; name='Waning Gibbous'; }
  else if (phase < 0.75)  { icon='🌗'; name='Last Quarter'; }
  else                    { icon='🌘'; name='Waning Crescent'; }
  return { phase, icon, name, illum };
}

function nextMoonPhase(targetPhase, afterDate) {
  const synodicMonth = 29.530588853;
  const jd0 = julianDate(afterDate);
  const k0 = (jd0 - 2451550.1) / synodicMonth;
  const currentPhase = k0 - Math.floor(k0);
  let daysToTarget = (targetPhase - currentPhase) * synodicMonth;
  if (daysToTarget <= 0.1) daysToTarget += synodicMonth;
  const targetJD = jd0 + daysToTarget;
  return new Date((targetJD - 2440587.5) * 86400000);
}

function moonRiseSet(date, lat, lng) {
  // Simplified moonrise/moonset calculation
  // Uses moon's approximate RA/Dec and observer's latitude
  const jd = julianDate(date);
  const T = (jd - 2451545.0) / 36525;
  // Moon's mean longitude
  const L0 = 218.316 + 13.176396 * (jd - 2451545.0);
  const M = 134.963 + 13.064993 * (jd - 2451545.0);
  const F = 93.272 + 13.229350 * (jd - 2451545.0);
  const l = L0 + 6.289 * Math.sin(toRad(M));
  const b = 5.128 * Math.sin(toRad(F));
  // Convert to equatorial
  const eps = 23.439 - 0.013 * T;
  const ra = toDeg(Math.atan2(Math.sin(toRad(l)) * Math.cos(toRad(eps)) - Math.tan(toRad(b)) * Math.sin(toRad(eps)), Math.cos(toRad(l))));
  const dec = toDeg(Math.asin(Math.sin(toRad(b)) * Math.cos(toRad(eps)) + Math.cos(toRad(b)) * Math.sin(toRad(eps)) * Math.sin(toRad(l))));
  // Hour angle at rise/set (h0 = -0.583 for moon + parallax ~0.95°)
  const h0 = -0.583 + 0.95;
  const cosH = (Math.sin(toRad(h0)) - Math.sin(toRad(lat)) * Math.sin(toRad(dec))) /
               (Math.cos(toRad(lat)) * Math.cos(toRad(dec)));
  if (Math.abs(cosH) > 1) return {rise: null, set: null, circumpolar: cosH < -1};
  const H = toDeg(Math.acos(cosH));
  // GMST at midnight
  const jd0 = Math.floor(jd) + 0.5;
  const GMST0 = (6.697375 + 0.0657098242 * (jd0 - 2451545.0)) % 24;
  // Moon's transit time
  const transit = ((ra / 15 - GMST0 - lng / 15) % 24 + 24) % 24;
  const riseH = (transit - H / 15 + 24) % 24;
  const setH = (transit + H / 15) % 24;
  const startOfDay = new Date(date); startOfDay.setHours(0,0,0,0);
  return {
    rise: new Date(startOfDay.getTime() + riseH * 3600000),
    set: new Date(startOfDay.getTime() + setH * 3600000)
  };
}

function renderMoon() {
  const now = new Date();
  const today = now.getDate();
  const yr = now.getFullYear(), mo = now.getMonth();
  const daysInMonth = new Date(yr, mo+1, 0).getDate();
  const firstDay = new Date(yr, mo, 1).getDay();
  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  document.getElementById('moon-month-label').textContent = `${monthNames[mo]} ${yr}`;

  let html = '';
  for (let i = 0; i < firstDay; i++) html += '<div></div>';
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(yr, mo, d, 12);
    const info = moonPhaseInfo(date);
    const isToday = d === today;
    html += `<div class="moon-day${isToday?' today':''}" title="${info.name} (${info.illum}%)">
      <div class="day-num">${d}</div>
      <div class="moon-icon">${info.icon}</div>
      <div class="pct">${info.illum}%</div>
    </div>`;
  }
  document.getElementById('moon-grid').innerHTML = html;

  const today_info = moonPhaseInfo(now);
  document.getElementById('moon-phase-icon').textContent = today_info.icon;
  document.getElementById('moon-phase-name').textContent = today_info.name;
  document.getElementById('moon-illum').textContent = `Illumination: ${today_info.illum}%`;

  const rs = moonRiseSet(now, userLat, userLng);
  document.getElementById('moonrise').textContent = rs.rise ? fmtTime(rs.rise) : rs.circumpolar ? 'Circumpolar' : 'Below horizon';
  document.getElementById('moonset').textContent = rs.set ? fmtTime(rs.set) : '—';

  const nextFull = nextMoonPhase(0.5, now);
  const nextNew = nextMoonPhase(0, now);
  const daysToFull = Math.ceil((nextFull - now) / 86400000);
  const daysToNew = Math.ceil((nextNew - now) / 86400000);
  document.getElementById('full-moon-countdown').textContent = `${daysToFull}d`;
  document.getElementById('new-moon-countdown').textContent = `${daysToNew}d`;
  document.getElementById('full-moon-date').textContent = fmtDate(nextFull);
  document.getElementById('new-moon-date').textContent = fmtDate(nextNew);
}

// ============================================================
// PLANETS
// ============================================================
// Orbital elements from Van Flandern & Pulkkinen (1979)
const PLANET_ELEMENTS = {
  Mercury:{a:0.38710,e0:0.20564,e1:0.00002,i:7.005,L0:252.25,L1:149472.67,lp:77.46,Om:48.33,color:'#aaa',symbol:'☿'},
  Venus:  {a:0.72333,e0:0.00678,e1:-0.00005,i:3.395,L0:181.98,L1:58517.82,lp:131.53,Om:76.68,color:'#e8c86d',symbol:'♀'},
  Mars:   {a:1.52366,e0:0.09341,e1:0.00009,i:1.850,L0:355.43,L1:19140.30,lp:336.09,Om:49.56,color:'#c1440e',symbol:'♂'},
  Jupiter:{a:5.20336,e0:0.04854,e1:0.00016,i:1.303,L0:34.35,L1:3034.91,lp:14.33,Om:100.46,color:'#c88b3a',symbol:'♃'},
  Saturn: {a:9.53707,e0:0.05551,e1:-0.00035,i:2.489,L0:50.08,L1:1222.11,lp:92.43,Om:113.66,color:'#e4d191',symbol:'♄'},
  Uranus: {a:19.1913,e0:0.04630,e1:-0.00003,i:0.773,L0:314.06,L1:428.46,lp:170.96,Om:74.23,color:'#7de8e8',symbol:'⛢'},
  Neptune:{a:30.0690,e0:0.00899,e1:0.00001,i:1.770,L0:304.35,L1:218.49,lp:44.97,Om:131.72,color:'#5b7fde',symbol:'♆'},
};

function solvekepler(M, e) {
  let E = M;
  for (let i = 0; i < 10; i++) E = M + e * Math.sin(E);
  return E;
}

function getPlanetEcliptic(name, jd) {
  const el = PLANET_ELEMENTS[name];
  const T = (jd - 2451545.0) / 36525;
  const d = jd - 2451545.0;
  const L = (el.L0 + el.L1 * d / 36525) % 360;
  const e = el.e0 + el.e1 * T;
  const M = toRad((L - el.lp + 360) % 360);
  const E = solvekepler(M, e);
  const v = 2 * Math.atan(Math.sqrt((1+e)/(1-e)) * Math.tan(E/2));
  const r = el.a * (1 - e * Math.cos(E));
  // Heliocentric ecliptic coords
  const om = toRad(el.Om), w = toRad((el.lp - el.Om + 360) % 360), iRad = toRad(el.i);
  const xh = r * (Math.cos(om) * Math.cos(v + w) - Math.sin(om) * Math.sin(v + w) * Math.cos(iRad));
  const yh = r * (Math.sin(om) * Math.cos(v + w) + Math.cos(om) * Math.sin(v + w) * Math.cos(iRad));
  const zh = r * Math.sin(v + w) * Math.sin(iRad);
  return {x: xh, y: yh, z: zh, r};
}

function getEarthEcliptic(jd) {
  const d = jd - 2451545.0;
  const L = toRad((100.46457 + 0.98564736 * d) % 360);
  const M = toRad((357.52911 + 0.98560025 * d) % 360);
  const e = 0.016708634;
  const C = (1.9146 * Math.sin(M) + 0.019993 * Math.sin(2*M)) * Math.PI / 180;
  const r = 1.000001018 * (1 - e*e) / (1 + e * Math.cos(M + C));
  const lon = L + C;
  return {x: r * Math.cos(lon), y: r * Math.sin(lon), z: 0, r};
}

function eclipticToEquatorial(x, y, z, jd) {
  const eps = toRad(23.439 - 0.0000004 * (jd - 2451545));
  return {
    x: x,
    y: y * Math.cos(eps) - z * Math.sin(eps),
    z: y * Math.sin(eps) + z * Math.cos(eps)
  };
}

function equatorialToHorizontal(ra, dec, jd, lat, lng) {
  // GMST in degrees
  const T = (jd - 2451545.0) / 36525;
  let GMST = 280.46061837 + 360.98564736629 * (jd - 2451545.0) + 0.000387933 * T * T;
  GMST = ((GMST % 360) + 360) % 360;
  const LST = (GMST + lng + 360) % 360;
  const HA = toRad((LST - ra + 360) % 360);
  const decR = toRad(dec);
  const latR = toRad(lat);
  const sinAlt = Math.sin(decR) * Math.sin(latR) + Math.cos(decR) * Math.cos(latR) * Math.cos(HA);
  const alt = toDeg(Math.asin(sinAlt));
  const cosAz = (Math.sin(decR) - Math.sin(latR) * sinAlt) / (Math.cos(latR) * Math.cos(toRad(alt)));
  let az = toDeg(Math.acos(Math.max(-1, Math.min(1, cosAz))));
  if (Math.sin(HA) > 0) az = 360 - az;
  return {alt, az};
}

function getPlanetPosition(name, jd) {
  const p = getPlanetEcliptic(name, jd);
  const e = getEarthEcliptic(jd);
  // Geocentric
  const dx = p.x - e.x, dy = p.y - e.y, dz = p.z - e.z;
  const eq = eclipticToEquatorial(dx, dy, dz, jd);
  const ra = toDeg(Math.atan2(eq.y, eq.x));
  const dec = toDeg(Math.atan2(eq.z, Math.sqrt(eq.x*eq.x + eq.y*eq.y)));
  const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
  return { ra: (ra + 360) % 360, dec, dist };
}

function getMagnitude(name, dist, r, phase) {
  const H = {Mercury:-0.36,Venus:-4.34,Mars:-1.51,Jupiter:-9.40,Saturn:-8.88,Uranus:-7.19,Neptune:-6.87};
  const base = H[name] || -5;
  return base + 5 * Math.log10(r * dist);
}

function azToCompass(az) {
  const dirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  return dirs[Math.round(az / 22.5) % 16];
}

function renderPlanets() {
  const now = new Date();
  const jd = julianDate(now);
  const earth = getEarthEcliptic(jd);
  const tbody = document.getElementById('planet-tbody');
  const rows = [];
  const guide = [];

  for (const [name, el] of Object.entries(PLANET_ELEMENTS)) {
    const pos = getPlanetPosition(name, jd);
    const hor = equatorialToHorizontal(pos.ra, pos.dec, jd, userLat, userLng);
    // Find best time (when altitude is highest tonight)
    let bestAlt = -90, bestTime = null, bestAz = 0;
    for (let h = 18; h <= 30; h++) {
      const t = new Date(now); t.setHours(0,0,0,0); t.setTime(t.getTime() + h * 3600000);
      const jdt = julianDate(t);
      const pt = getPlanetPosition(name, jdt);
      const ht = equatorialToHorizontal(pt.ra, pt.dec, jdt, userLat, userLng);
      if (ht.alt > bestAlt) { bestAlt = ht.alt; bestTime = t; bestAz = ht.az; }
    }
    const visible = bestAlt > 10;
    const visClass = bestAlt > 30 ? 'vis-good' : bestAlt > 10 ? 'vis-ok' : 'vis-poor';
    const visText = bestAlt > 30 ? 'Good' : bestAlt > 10 ? 'Fair' : 'Poor/Below';
    const pEl = PLANET_ELEMENTS[name];
    const mag = getMagnitude(name, pos.dist, earth.r, 0.5);

    rows.push(`<tr>
      <td><span style="color:${pEl.color};font-size:18px">${pEl.symbol}</span> <strong>${name}</strong></td>
      <td><div class="vis-bar"><span class="vis-dot ${visClass}"></span>${visText}</div></td>
      <td>${bestTime && visible ? fmtTime(bestTime) : '—'}</td>
      <td>${visible ? `<span class="dir-compass">${azToCompass(bestAz)}</span>` : '—'}</td>
      <td>${bestAlt > 0 ? Math.round(bestAlt) + '°' : 'Below'}</td>
      <td>${mag.toFixed(1)}</td>
    </tr>`);

    if (visible) {
      guide.push(`<strong>${pEl.symbol} ${name}</strong>: Look ${azToCompass(bestAz)} at ${bestTime ? fmtTime(bestTime) : '—'}, reaching ${Math.round(bestAlt)}° altitude.`);
    }
  }

  tbody.innerHTML = rows.join('');
  document.getElementById('planet-guide').innerHTML = guide.length
    ? guide.map(g => `<div style="margin-bottom:8px">• ${g}</div>`).join('')
    : '<div style="color:var(--muted)">No bright planets well-placed tonight.</div>';
}

// ============================================================
// SOLAR EVENTS
// ============================================================
const SOLAR_EVENTS = [
  {date:'2026-03-20',name:'Spring Equinox',icon:'🌸',type:'season',desc:'Sun crosses celestial equator northward. Equal day and night worldwide.'},
  {date:'2026-06-21',name:'Summer Solstice',icon:'☀️',type:'season',desc:'Longest day of the year in the Northern Hemisphere. Sun reaches its highest point.'},
  {date:'2026-08-12',name:'Total Solar Eclipse',icon:'🌑',type:'eclipse',desc:'Path of totality crosses Greenland, Iceland, Spain and North Africa. Max duration ~2m18s.'},
  {date:'2026-09-23',name:'Autumn Equinox',icon:'🍂',type:'season',desc:'Sun crosses equator southward. Equal day and night worldwide.'},
  {date:'2026-12-21',name:'Winter Solstice',icon:'❄️',type:'season',desc:'Shortest day of the year in the Northern Hemisphere.'},
  {date:'2027-02-06',name:'Annular Solar Eclipse',icon:'💍',type:'eclipse',desc:'Ring of fire eclipse visible from South America and Atlantic.'},
  {date:'2027-08-02',name:'Total Solar Eclipse',icon:'🌑',type:'eclipse',desc:'Path crosses North Africa, Arabian Peninsula and South Asia. Longest totality since 1991.'},
  // Meteor showers 2026
  {date:'2026-01-03',name:'Quadrantids Peak',icon:'☄️',type:'meteor',desc:'Up to 120 meteors/hour. Radiant near Boötes. Best viewing before dawn.'},
  {date:'2026-04-22',name:'Lyrids Peak',icon:'☄️',type:'meteor',desc:'Up to 20 meteors/hour. Radiant near Vega. Active April 16–25.'},
  {date:'2026-05-06',name:'Eta Aquariids Peak',icon:'☄️',type:'meteor',desc:'Up to 50 meteors/hour. Debris from Halley\'s Comet. Best from Southern Hemisphere.'},
  {date:'2026-07-29',name:'Delta Aquariids Peak',icon:'☄️',type:'meteor',desc:'Up to 20 meteors/hour. Best from southern latitudes.'},
  {date:'2026-08-12',name:'Perseids Peak',icon:'☄️',type:'meteor',desc:'Up to 100 meteors/hour. One of the best annual showers. Radiant in Perseus.'},
  {date:'2026-10-21',name:'Orionids Peak',icon:'☄️',type:'meteor',desc:'Up to 20 meteors/hour. Also from Halley\'s Comet debris. Radiant near Betelgeuse.'},
  {date:'2026-11-17',name:'Leonids Peak',icon:'☄️',type:'meteor',desc:'Up to 15 meteors/hour. Can produce storms in some years. Radiant in Leo.'},
  {date:'2026-12-13',name:'Geminids Peak',icon:'☄️',type:'meteor',desc:'Up to 150 meteors/hour. Best annual shower, associated with asteroid 3200 Phaethon.'},
  {date:'2027-03-29',name:'Spring Equinox',icon:'🌸',type:'season',desc:'Sun crosses celestial equator northward.'},
  {date:'2027-06-21',name:'Summer Solstice',icon:'☀️',type:'season',desc:'Longest day in Northern Hemisphere.'},
  {date:'2025-08-12',name:'Perseids Peak',icon:'☄️',type:'meteor',desc:'Up to 100 meteors/hour. Radiant in Perseus.'},
  {date:'2025-12-13',name:'Geminids Peak',icon:'☄️',type:'meteor',desc:'Up to 150 meteors/hour. Best viewing from dark skies.'},
];

let eventFilter = 'all';

function filterEvents(f) {
  eventFilter = f;
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  document.querySelector(`[data-filter="${f}"]`).classList.add('active');
  renderEvents();
}

function renderEvents() {
  const now = new Date();
  const sorted = SOLAR_EVENTS.map(e => ({...e, dateObj: new Date(e.date)}))
    .filter(e => eventFilter === 'all' || e.type === eventFilter)
    .sort((a, b) => a.dateObj - b.dateObj);

  const upcoming = sorted.filter(e => e.dateObj >= now);
  if (upcoming.length) {
    const n = upcoming[0];
    const days = Math.ceil((n.dateObj - now) / 86400000);
    document.getElementById('next-event').innerHTML = `
      <div style="font-size:20px;margin-bottom:6px">${n.icon} <strong>${n.name}</strong></div>
      <div style="color:var(--accent);font-size:14px">${fmtDate(n.dateObj)}</div>
      <div style="color:var(--muted);font-size:12px;margin-top:4px">In ${days} day${days!==1?'s':''}</div>
    `;
  }

  document.getElementById('event-list').innerHTML = sorted.map(e => {
    const days = Math.ceil((e.dateObj - now) / 86400000);
    const past = e.dateObj < now;
    return `<div class="event-item${past?' opacity-60':''}" style="${past?'opacity:0.5':''}">
      <span class="event-icon">${e.icon}</span>
      <div class="event-info">
        <div class="name">${e.name}</div>
        <div class="date">${fmtDate(e.dateObj)}</div>
        <div class="desc">${e.desc}</div>
      </div>
      <div class="event-days ${past?'past':''}">
        <div class="num">${past ? '✓' : days}</div>
        <div class="lbl">${past ? 'past' : days===1?'day':'days'}</div>
      </div>
    </div>`;
  }).join('');
}

// ============================================================
// STAR CHART
// ============================================================
// Major bright stars: [ra_deg, dec_deg, vmag, name]
const STARS = [
  [101.287,-16.716,-1.46,'Sirius'],[95.988,-52.696,-0.72,'Canopus'],[213.915,19.182,-0.04,'Arcturus'],
  [279.234,38.783,0.03,'Vega'],[79.172,45.998,0.08,'Capella'],[78.634,-8.202,0.12,'Rigel'],
  [114.825,5.225,0.34,'Procyon'],[24.429,-57.237,0.46,'Achernar'],[88.793,7.407,0.50,'Betelgeuse'],
  [210.956,-60.373,0.61,'Hadar'],[297.696,8.868,0.77,'Altair'],[68.980,16.509,0.85,'Aldebaran'],
  [247.352,-26.432,0.96,'Antares'],[201.298,-11.161,0.98,'Spica'],[116.329,28.026,1.14,'Pollux'],
  [344.413,-29.622,1.16,'Fomalhaut'],[310.358,45.280,1.25,'Deneb'],[191.930,-59.689,1.25,'Mimosa'],
  [152.093,11.967,1.35,'Regulus'],[104.657,-28.972,1.50,'Adhara'],[113.649,31.888,1.58,'Castor'],
  [187.791,-57.113,1.63,'Gacrux'],[263.402,-37.104,1.63,'Shaula'],[81.283,6.350,1.64,'Bellatrix'],
  [81.572,28.607,1.65,'Elnath'],[138.300,-69.717,1.68,'Miaplacidus'],[84.053,-1.202,1.70,'Alnilam'],
  [85.190,-1.943,1.77,'Alnitak'],[51.081,49.861,1.79,'Mirfak'],[165.932,61.751,1.79,'Dubhe'],
  [107.097,-26.393,1.84,'Wezen'],[193.507,55.960,1.77,'Alioth'],[276.043,-34.385,1.85,'Kaus Aus'],
  [206.885,49.313,1.86,'Alkaid'],[125.628,-59.509,1.86,'Avior'],[211.670,-36.370,2.06,'Menkent'],
  [252.166,-69.028,1.91,'Atria'],[99.428,16.399,1.93,'Alhena'],[306.412,-56.735,1.94,'Peacock'],
  [95.676,-17.956,1.98,'Mirzam'],[141.897,-8.659,1.98,'Alphard'],[31.793,23.463,2.00,'Hamal'],
  [37.954,89.264,1.97,'Polaris'],[10.897,-17.987,2.04,'Diphda'],[283.816,-26.297,2.05,'Nunki'],
  [177.265,14.572,2.14,'Denebola'],[154.993,19.842,2.01,'Algieba'],[17.433,35.621,2.07,'Mirach'],
  [233.672,26.715,2.23,'Alphecca'],[86.939,-9.670,2.07,'Saiph'],[10.127,56.537,2.24,'Schedar'],
  [200.981,54.925,2.27,'Mizar'],[222.676,27.074,2.35,'Izar'],[222.676,74.156,2.07,'Kochab'],
  [45.570,4.090,2.54,'Menkar'],[47.042,40.956,2.12,'Algol'],[220.482,-60.833,0.77,'Acrux'],
  [258.038,14.390,2.08,'Rasalhague'],[269.151,51.489,2.23,'Etamin'],[2.294,59.150,2.27,'Caph'],
  [320.563,62.586,2.47,'Alderamin'],[345.698,15.205,2.49,'Markab'],[326.046,9.875,2.40,'Enif'],
  [2.097,29.091,2.07,'Alpheratz'],[3.309,15.184,2.83,'Algenib'],[14.177,60.717,2.47,'Navi'],
  [30.975,42.330,2.10,'Almach'],[168.527,20.524,2.56,'Zosma'],[121.886,-40.003,2.25,'Naos'],
  [136.999,-43.433,2.23,'Suhail'],[187.466,-57.113,1.63,'Gacrux2'],[180.861,-59.689,2.09,'Imai'],
  // Fainter but important
  [116.329,28.026,1.16,'Pollux2'],[112.0,32.0,2.9,'Mebsuda'],[93.7,22.5,1.9,'Tejat'],
  [109.3,20.2,2.1,'Propus'],[122.4,47.2,2.6,'Menkalinan'],[100.98,-9.55,2.4,'Wezn'],
  [60.17,12.49,2.87,'Taurus1'],[56.87,24.11,2.87,'Pleiade1'],[59.46,24.36,2.9,'Pleiade2'],
  [63.5,9.93,3.0,'Ain'],[95.74,12.83,3.2,'Mintaka2'],[270.0,-34.4,2.7,'Kaus Med'],
  [274.4,-36.8,2.8,'Kaus Bor'],[290.7,-27.0,2.7,'Ascella'],[285.0,-29.9,2.9,'Albaldah'],
  [160.7,-64.4,2.2,'Tureis'],[135.9,-43.2,2.5,'Asmidiske'],[222.7,-43.1,2.3,'Muhlifain'],
  [145.3,-43.3,2.7,'Alsciaukat'],[169.6,-2.77,2.14,'Alkes'],[186.7,-63.1,2.8,'Musca1'],
];

// Constellation lines as pairs of star indices (by name lookup)
const CON_LINES_NAMED = [
  // Orion
  ['Betelgeuse','Bellatrix'],['Betelgeuse','Alnilam'],['Bellatrix','Alnilam'],
  ['Alnilam','Alnitak'],['Alnilam','Rigel'],['Alnitak','Rigel'],['Alnitak','Saiph'],
  // Ursa Major (Big Dipper)
  ['Dubhe','Merak'],['Merak','Phecda'],['Phecda','Megrez'],['Megrez','Alioth'],
  ['Alioth','Mizar'],['Mizar','Alkaid'],['Megrez','Dubhe'],
  // Cassiopeia
  ['Caph','Schedar'],['Schedar','Navi'],['Navi','Ruchbah'],['Ruchbah','Segin'],
  // Scorpius
  ['Antares','Shaula'],['Antares','Graffias'],
  // Leo
  ['Regulus','Zosma'],['Zosma','Denebola'],['Regulus','Algieba'],
  // Virgo
  ['Spica','Porrima'],
  // Centaurus
  ['Acrux','Mimosa'],['Hadar','Rigil Kentaurus'],
  // Crux
  ['Acrux','Gacrux'],['Mimosa','Imai'],
  // Cygnus
  ['Deneb','Sadr'],['Albireo','Sadr'],
  // Perseus
  ['Mirfak','Algol'],
  // Gemini
  ['Castor','Pollux'],['Castor','Alhena'],['Pollux','Alhena'],
  // Aquila
  ['Altair','Tarazed'],
  // Pegasus
  ['Markab','Alpheratz'],['Alpheratz','Algenib'],['Algenib','Markab'],
  // Andromeda
  ['Alpheratz','Mirach'],['Mirach','Almach'],
];

// Extra stars for constellation lines
const EXTRA_STARS = [
  [165.459,56.382,2.37,'Merak'],[178.457,53.695,2.44,'Phecda'],[183.857,57.033,3.32,'Megrez'],
  [258.7,36.8,2.78,'Graffias'],[205.0,-53.5,2.75,'Rigil Kentaurus'],
  [305.6,40.3,2.23,'Sadr'],[292.7,27.96,3.09,'Albireo'],[281.1,13.86,2.72,'Tarazed'],
  [267.5,-37.04,2.84,'Porrima2'],[204.9,-53.5,2.75,'Porrima'],[170.3,-16.5,2.73,'Porrima3'],
  [10.9,36.1,3.27,'Segin'],[14.2,60.2,2.66,'Ruchbah'],
];

const ALL_STARS = [...STARS, ...EXTRA_STARS];

let chartInitialized = false;
let chartViewAz = 0, chartViewEl = 50;
let chartCanvas, chartCtx;
let chartDragX = 0, chartDragY = 0;
let hoveredStar = null;

function initStarChart() {
  if (chartInitialized) { drawStarChart(); return; }
  chartInitialized = true;
  const wrap = document.getElementById('star-canvas-wrap');
  chartCanvas = document.getElementById('star-canvas');
  chartCanvas.width = wrap.offsetWidth;
  chartCanvas.height = wrap.offsetHeight;
  chartCtx = chartCanvas.getContext('2d');

  const dt = document.getElementById('chart-datetime');
  const now = new Date();
  now.setSeconds(0,0);
  dt.value = now.toISOString().slice(0,16);

  chartViewEl = Math.min(80, Math.max(10, 90 - Math.abs(userLat) * 0.3));

  chartCanvas.addEventListener('mousedown', e => {
    chartDragging = true;
    chartDragX = e.clientX; chartDragY = e.clientY;
  });
  window.addEventListener('mouseup', () => chartDragging = false);
  window.addEventListener('mousemove', e => {
    if (!chartDragging) { checkStarHover(e); return; }
    const dx = e.clientX - chartDragX, dy = e.clientY - chartDragY;
    chartViewAz = (chartViewAz - dx * 0.3 + 360) % 360;
    chartViewEl = Math.max(5, Math.min(85, chartViewEl + dy * 0.2));
    chartDragX = e.clientX; chartDragY = e.clientY;
    drawStarChart();
  });
  chartCanvas.addEventListener('wheel', e => {
    e.preventDefault();
    chartFov = Math.max(10, Math.min(120, chartFov + e.deltaY * 0.05));
    document.getElementById('chart-fov').value = Math.round(chartFov);
    drawStarChart();
  });
  // Touch support
  let lastTouch = null;
  chartCanvas.addEventListener('touchstart', e => { lastTouch = e.touches[0]; });
  chartCanvas.addEventListener('touchmove', e => {
    e.preventDefault();
    if (!lastTouch) return;
    const dx = e.touches[0].clientX - lastTouch.clientX;
    const dy = e.touches[0].clientY - lastTouch.clientY;
    chartViewAz = (chartViewAz - dx * 0.3 + 360) % 360;
    chartViewEl = Math.max(5, Math.min(85, chartViewEl + dy * 0.2));
    lastTouch = e.touches[0];
    drawStarChart();
  }, {passive:false});
  chartCanvas.addEventListener('click', e => {
    if (hoveredStar) showStarInfo(hoveredStar, e.clientX, e.clientY);
  });

  document.getElementById('chart-datetime').addEventListener('change', drawStarChart);
  document.getElementById('chart-fov').addEventListener('change', e => { chartFov = +e.target.value; drawStarChart(); });
  document.getElementById('chart-conlines').addEventListener('change', drawStarChart);
  document.getElementById('chart-grid').addEventListener('change', drawStarChart);

  drawStarChart();
}

function resetChart() {
  chartViewAz = 180; chartViewEl = 45; chartFov = 60;
  document.getElementById('chart-fov').value = 60;
  drawStarChart();
}

function altAzToScreen(alt, az, W, H) {
  // Project from alt/az to screen using stereographic
  const fovR = toRad(chartFov);
  const scale = Math.min(W, H) / 2 / Math.tan(fovR / 2);
  // Angular distance from view center
  const viewAltR = toRad(chartViewEl), viewAzR = toRad(chartViewAz);
  const altR = toRad(alt), azR = toRad(az);
  const cosA = Math.sin(viewAltR)*Math.sin(altR) + Math.cos(viewAltR)*Math.cos(altR)*Math.cos(azR-viewAzR);
  if (cosA < 0.1) return null;
  const sinD = Math.sqrt(1-cosA*cosA);
  const dA = sinD / cosA;
  const dAz = azR - viewAzR;
  const dx = Math.cos(altR) * Math.sin(dAz);
  const dy = Math.sin(altR)*Math.cos(viewAltR) - Math.cos(altR)*Math.sin(viewAltR)*Math.cos(dAz);
  const px = W/2 + scale * dx / Math.max(0.01, sinD) * dA;
  const py = H/2 - scale * dy / Math.max(0.01, sinD) * dA;
  return {x: px, y: py};
}

function raDecToAltAz(ra, dec, jd, lat, lng) {
  const T = (jd - 2451545.0) / 36525;
  let GMST = 280.46061837 + 360.98564736629 * (jd - 2451545.0) + 0.000387933 * T * T;
  GMST = ((GMST % 360) + 360) % 360;
  const LST = (GMST + lng + 360) % 360;
  const HA = toRad((LST - ra + 360) % 360);
  const decR = toRad(dec), latR = toRad(lat);
  const sinAlt = Math.sin(decR)*Math.sin(latR) + Math.cos(decR)*Math.cos(latR)*Math.cos(HA);
  const alt = toDeg(Math.asin(Math.max(-1,Math.min(1,sinAlt))));
  const cosAz = (Math.sin(decR) - Math.sin(latR)*sinAlt) / (Math.cos(latR)*Math.cos(toRad(alt)));
  let az = toDeg(Math.acos(Math.max(-1,Math.min(1,cosAz))));
  if (Math.sin(HA) > 0) az = 360 - az;
  return {alt, az};
}

function drawStarChart() {
  if (!chartCanvas || !chartCtx) return;
  const W = chartCanvas.width, H = chartCanvas.height;
  const ctx = chartCtx;
  const dtVal = document.getElementById('chart-datetime').value;
  const dt = dtVal ? new Date(dtVal) : new Date();
  const jd = julianDate(dt);
  const showGrid = document.getElementById('chart-grid').checked;
  const showCon = document.getElementById('chart-conlines').checked;

  // Background
  const grad = ctx.createRadialGradient(W/2,H/2,0,W/2,H/2,Math.min(W,H)/2);
  grad.addColorStop(0,'#050a15');
  grad.addColorStop(0.7,'#020508');
  grad.addColorStop(1,'#000');
  ctx.fillStyle = grad;
  ctx.fillRect(0,0,W,H);

  // Clip to circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(W/2,H/2,Math.min(W,H)/2-1,0,Math.PI*2);
  ctx.clip();

  // Atmosphere glow at horizon
  const atmGrad = ctx.createRadialGradient(W/2,H/2*1.5,0,W/2,H/2,Math.min(W,H)/2);
  atmGrad.addColorStop(0,'rgba(0,50,100,0)');
  atmGrad.addColorStop(0.8,'rgba(0,30,60,0)');
  atmGrad.addColorStop(1,'rgba(0,60,100,0.2)');
  ctx.fillStyle = atmGrad;
  ctx.fillRect(0,0,W,H);

  // Grid
  if (showGrid) {
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 0.5;
    for (let alt = 0; alt <= 90; alt += 15) {
      ctx.beginPath();
      let first = true;
      for (let az = 0; az <= 360; az += 5) {
        const pt = altAzToScreen(alt, az, W, H);
        if (!pt) { first = true; continue; }
        first ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y);
        first = false;
      }
      ctx.stroke();
    }
    for (let az = 0; az < 360; az += 30) {
      ctx.beginPath();
      let first = true;
      for (let alt = 0; alt <= 90; alt += 5) {
        const pt = altAzToScreen(alt, az, W, H);
        if (!pt) { first = true; continue; }
        first ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y);
        first = false;
      }
      ctx.stroke();
    }
    // Cardinal labels
    const cards = [{dir:'N',az:0},{dir:'E',az:90},{dir:'S',az:180},{dir:'W',az:270}];
    for (const c of cards) {
      const pt = altAzToScreen(2, c.az, W, H);
      if (pt) {
        ctx.fillStyle = 'rgba(100,180,255,0.6)';
        ctx.font = '12px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(c.dir, pt.x, pt.y);
      }
    }
  }

  // Build star screen positions
  chartStarData = [];
  for (const s of ALL_STARS) {
    const [ra, dec, mag, name] = s;
    const {alt, az} = raDecToAltAz(ra, dec, jd, userLat, userLng);
    if (alt < -5) continue;
    const pt = altAzToScreen(alt, az, W, H);
    if (!pt) continue;
    chartStarData.push({ra, dec, mag, name, alt, az, x: pt.x, y: pt.y});
  }

  // Constellation lines
  if (showCon) {
    ctx.strokeStyle = 'rgba(0,150,255,0.25)';
    ctx.lineWidth = 0.8;
    const starByName = {};
    for (const s of chartStarData) if (s.name) starByName[s.name] = s;
    for (const [a, b] of CON_LINES_NAMED) {
      const sa = starByName[a], sb = starByName[b];
      if (!sa || !sb) continue;
      ctx.beginPath();
      ctx.moveTo(sa.x, sa.y);
      ctx.lineTo(sb.x, sb.y);
      ctx.stroke();
    }
  }

  // Stars
  for (const s of chartStarData) {
    const r = Math.max(0.5, 3.5 - s.mag * 0.6);
    const brightness = Math.min(1, (90 - Math.max(0, s.mag * 20)) / 90 + 0.4);
    const alpha = s.alt > 0 ? 1 : 0.3;
    // Color by spectral type (approximate by name)
    let color = '#ffffff';
    if (['Betelgeuse','Antares','Aldebaran'].includes(s.name)) color = '#ff9955';
    else if (['Rigel','Vega','Sirius','Regulus'].includes(s.name)) color = '#aaccff';
    else if (['Capella','Canopus'].includes(s.name)) color = '#ffffcc';
    else if (['Arcturus','Pollux'].includes(s.name)) color = '#ffcc88';

    ctx.globalAlpha = alpha;
    if (r > 1.5) {
      const g = ctx.createRadialGradient(s.x,s.y,0,s.x,s.y,r*2.5);
      g.addColorStop(0,color);
      g.addColorStop(0.3,color+'cc');
      g.addColorStop(1,'transparent');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x,s.y,r*2.5,0,Math.PI*2);
      ctx.fill();
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(s.x,s.y,r,0,Math.PI*2);
    ctx.fill();

    // Star name labels for bright stars
    if (s.mag < 1.5 && s.name && s.alt > 5) {
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px system-ui';
      ctx.textAlign = 'left';
      ctx.fillText(s.name, s.x+r+3, s.y+3);
    }
    ctx.globalAlpha = 1;
  }

  // Planets on star chart
  for (const [name, el] of Object.entries(PLANET_ELEMENTS)) {
    const pos = getPlanetPosition(name, jd);
    const {alt, az} = raDecToAltAz(pos.ra, pos.dec, jd, userLat, userLng);
    if (alt < -5) continue;
    const pt = altAzToScreen(alt, az, W, H);
    if (!pt) continue;
    ctx.fillStyle = el.color;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 4, 0, Math.PI*2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = el.color;
    ctx.font = 'bold 10px system-ui';
    ctx.textAlign = 'left';
    ctx.fillText(name, pt.x+6, pt.y+4);
    chartStarData.push({name, x:pt.x, y:pt.y, alt, az, mag:-2, isPlanet:true, color:el.color});
  }

  // Moon on chart
  const moonPos = getMoonPosition(jd);
  const moonAltAz = raDecToAltAz(moonPos.ra, moonPos.dec, jd, userLat, userLng);
  if (moonAltAz.alt > -5) {
    const pt = altAzToScreen(moonAltAz.alt, moonAltAz.az, W, H);
    if (pt) {
      const moonInfo = moonPhaseInfo(dt);
      ctx.font = '20px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(moonInfo.icon, pt.x, pt.y+7);
    }
  }

  ctx.restore();
}

function getMoonPosition(jd) {
  const d = jd - 2451545.0;
  const L = (218.316 + 13.176396 * d) % 360;
  const M = (134.963 + 13.064993 * d) % 360;
  const F = (93.272 + 13.229350 * d) % 360;
  const l = L + 6.289 * Math.sin(toRad(M));
  const b = 5.128 * Math.sin(toRad(F));
  const eps = 23.439;
  const ra = toDeg(Math.atan2(Math.sin(toRad(l))*Math.cos(toRad(eps)) - Math.tan(toRad(b))*Math.sin(toRad(eps)), Math.cos(toRad(l))));
  const dec = toDeg(Math.asin(Math.sin(toRad(b))*Math.cos(toRad(eps)) + Math.cos(toRad(b))*Math.sin(toRad(eps))*Math.sin(toRad(l))));
  return {ra: (ra+360)%360, dec};
}

function checkStarHover(e) {
  if (!chartStarData || !chartCanvas) return;
  const rect = chartCanvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) * (chartCanvas.width / rect.width);
  const my = (e.clientY - rect.top) * (chartCanvas.height / rect.height);
  let closest = null, minD = 15;
  for (const s of chartStarData) {
    const d = Math.hypot(s.x - mx, s.y - my);
    if (d < minD) { minD = d; closest = s; }
  }
  hoveredStar = closest;
  chartCanvas.style.cursor = closest ? 'pointer' : chartDragging ? 'grabbing' : 'grab';
}

function showStarInfo(star, cx, cy) {
  const tt = document.getElementById('star-tooltip');
  document.getElementById('st-name').textContent = star.name || 'Unknown';
  document.getElementById('st-info').innerHTML = `
    <div>Altitude: ${star.alt.toFixed(1)}°</div>
    <div>Azimuth: ${star.az.toFixed(1)}° (${azToCompass(star.az)})</div>
    ${!star.isPlanet ? `<div>Magnitude: ${star.mag.toFixed(1)}</div>` : ''}
    ${star.isPlanet ? '<div style="color:var(--accent3)">Planet</div>' : ''}
  `;
  const wrap = document.getElementById('star-canvas-wrap').getBoundingClientRect();
  tt.style.left = Math.min(cx - wrap.left + 10, wrap.width - 160) + 'px';
  tt.style.top = Math.max(0, cy - wrap.top - 60) + 'px';
  tt.style.display = 'block';
  setTimeout(() => tt.style.display = 'none', 4000);
}

// ============================================================
// NASA APOD
// ============================================================
let apodLoaded = false;
async function loadAPOD() {
  if (apodLoaded) return;
  apodLoaded = true;
  const el = document.getElementById('apod-content');
  try {
    const r = await fetch('https://api.nasa.gov/planetary/apod?api_key=DEMO_KEY');
    const d = await r.json();
    let media = '';
    if (d.media_type === 'image') {
      media = `<img id="apod-img" src="${d.hdurl || d.url}" alt="${d.title}" onerror="this.src='${d.url}'">`;
    } else if (d.media_type === 'video') {
      media = `<iframe id="apod-iframe" src="${d.url}" frameborder="0" allowfullscreen></iframe>`;
    }
    el.innerHTML = `
      ${media}
      <div id="apod-title">${d.title}</div>
      <div id="apod-date">📅 ${d.date}</div>
      <div id="apod-explanation">${d.explanation}</div>
      ${d.copyright ? `<div id="apod-copyright">© ${d.copyright}</div>` : ''}
      <div style="margin-top:12px;font-size:12px;color:var(--muted)">
        Powered by NASA APOD API · Images updated daily
      </div>
    `;
  } catch(e) {
    el.innerHTML = `<div style="color:var(--muted);padding:20px">
      Unable to load NASA APOD. Check your internet connection.<br>
      <a href="https://apod.nasa.gov" target="_blank" style="color:var(--accent)">Visit APOD directly →</a>
    </div>`;
  }
}

// ============================================================
// SPACE WEATHER
// ============================================================
let weatherLoaded = false;
async function loadWeather() {
  if (weatherLoaded) return;
  weatherLoaded = true;

  // Kp index
  try {
    const r = await fetch('https://services.swpc.noaa.gov/json/planetary_k_index_1m.json');
    const data = await r.json();
    const recent = data.slice(-1)[0];
    const kp = parseFloat(recent.kp_index || recent.kp || 0);
    document.getElementById('kp-val').textContent = kp.toFixed(1);
    const stormLevel = kp < 4 ? 'Quiet' : kp < 5 ? 'Active' : kp < 6 ? 'Minor Storm (G1)' : kp < 7 ? 'Moderate (G2)' : kp < 8 ? 'Strong (G3)' : 'Severe (G4+)';
    const kpColor = kp < 4 ? 'var(--green)' : kp < 5 ? 'var(--accent3)' : 'var(--red)';
    document.getElementById('storm-level').textContent = stormLevel;
    document.getElementById('storm-level').style.color = kpColor;
    document.getElementById('kp-val').style.color = kpColor;

    // Kp bar
    const bar = document.getElementById('kp-bar');
    const colors = ['#10b981','#10b981','#22c55e','#84cc16','#eab308','#f97316','#ef4444','#dc2626','#991b1b','#7f1d1d'];
    bar.innerHTML = colors.map((c,i) => `<div class="kp-seg" style="background:${c}${i < Math.floor(kp) ? '' : '33'}" title="Kp=${i}">${i < kp && i+1 > kp ? '<div class="kp-current-marker"></div>' : ''}</div>`).join('');

    const desc = kp < 3 ? 'Geomagnetic conditions are quiet. Aurora visible only at very high latitudes (above 65°N).' :
                 kp < 5 ? 'Unsettled conditions. Aurora may be visible at high latitudes (above 60°N).' :
                 kp < 6 ? 'Minor geomagnetic storm. Aurora visible at high to mid-latitudes (above 50°N).' :
                 kp < 7 ? 'Moderate storm. Aurora visible at mid-latitudes (above 45°N).' :
                 'Strong to severe storm. Aurora may be visible at low latitudes!';
    document.getElementById('kp-desc').textContent = desc;

    // Aurora zones
    const zones = [
      {name:'Alaska/Northern Canada',lat:'>65°N',threshold:2,color:'#10b981'},
      {name:'Scandinavia/Southern Canada',lat:'60-65°N',threshold:3,color:'#22c55e'},
      {name:'Northern UK/Northern US',lat:'55-60°N',threshold:4,color:'#eab308'},
      {name:'Central UK/Northern Europe',lat:'50-55°N',threshold:5,color:'#f97316'},
      {name:'Central Europe/Northern US states',lat:'45-50°N',threshold:6,color:'#ef4444'},
    ];
    document.getElementById('aurora-zones').innerHTML = zones.map(z => {
      const vis = kp >= z.threshold;
      return `<div class="aurora-zone" style="background:${vis?z.color+'20':'rgba(30,42,58,0.5)'};border:1px solid ${vis?z.color+'40':'var(--border)'}">
        <div>
          <div style="font-size:13px;font-weight:600">${z.name}</div>
          <div style="font-size:11px;color:var(--muted)">${z.lat}</div>
        </div>
        <div style="font-size:13px;color:${vis?z.color:'var(--muted)'}">
          ${vis ? '🌌 Possible!' : '❌ Not likely'}
        </div>
      </div>`;
    }).join('');
  } catch(e) { console.warn('Kp fetch failed', e); }

  // Solar wind
  try {
    const r = await fetch('https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json');
    const data = await r.json();
    const recent = data.slice(-1)[0];
    if (recent) {
      document.getElementById('sw-speed').textContent = Math.round(recent.proton_speed || 0);
      const bz = recent.bz_gsm || 0;
      document.getElementById('sw-bz').textContent = bz.toFixed(1);
      document.getElementById('sw-bz').style.color = bz < -5 ? 'var(--red)' : bz < 0 ? 'var(--accent3)' : 'var(--green)';
    }
  } catch(e) {
    try {
      const r = await fetch('https://services.swpc.noaa.gov/products/solar-wind/mag-7-day.json');
      const data = await r.json();
      const recent = data[data.length - 1];
      if (recent) {
        const bz = parseFloat(recent[3]);
        document.getElementById('sw-bz').textContent = bz.toFixed(1);
        document.getElementById('sw-bz').style.color = bz < -5 ? 'var(--red)' : bz < 0 ? 'var(--accent3)' : 'var(--green)';
      }
    } catch(e2) {}
  }

  // Solar flares
  try {
    const r = await fetch('https://services.swpc.noaa.gov/json/goes/primary/xray-flares-7-day.json');
    const flares = await r.json();
    const el = document.getElementById('flare-list');
    if (!flares || flares.length === 0) {
      el.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:8px">No significant solar flares in the past 7 days.</div>';
      return;
    }
    el.innerHTML = flares.slice(-8).reverse().map(f => {
      const cls = f.max_class ? f.max_class[0] : '?';
      const t = f.begin_time ? new Date(f.begin_time) : (f.time_tag ? new Date(f.time_tag) : null);
      const validT = t && !isNaN(t.getTime()) ? t : null;
      return `<div class="flare-item">
        <div class="flare-class flare-${cls}">${f.max_class || '?'}</div>
        <div>
          <div style="font-size:13px;font-weight:600">${cls === 'X' ? '⚠️ X-Class Flare' : cls === 'M' ? 'M-Class Flare' : 'Solar Flare'}</div>
          <div style="font-size:11px;color:var(--muted)">${validT ? fmtDate(validT) + ' ' + fmtTime(validT) : 'Unknown time'}</div>
        </div>
        ${f.noaa_ar_num ? `<div style="font-size:11px;color:var(--muted);margin-left:auto">AR ${f.noaa_ar_num}</div>` : ''}
      </div>`;
    }).join('');
  } catch(e) {
    document.getElementById('flare-list').innerHTML = '<div style="color:var(--muted);font-size:13px;padding:8px">Unable to load flare data.</div>';
  }
}

// ============================================================
// INIT
// ============================================================
function scatterSparkles() {
  const bg = document.getElementById('cosmos-bg');
  const colors = ['#ffffff','#c4b5fd','#fbbf24','#a78bfa'];
  const sparkleSvg = (c) => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none">
    <path d="M12 0 L14 10 L24 12 L14 14 L12 24 L10 14 L0 12 L10 10 Z" fill="${c}"/>
  </svg>`;
  for (let i = 0; i < 28; i++) {
    const s = document.createElement('div');
    s.className = 'sparkle';
    const size = 0.4 + Math.random() * 1.1;
    s.style.left = Math.random() * 100 + '%';
    s.style.top = Math.random() * 100 + '%';
    s.style.transform = `scale(${size})`;
    s.style.animationDelay = (Math.random() * 3) + 's';
    s.style.animationDuration = (2 + Math.random() * 3) + 's';
    s.innerHTML = sparkleSvg(colors[Math.floor(Math.random() * colors.length)]);
    bg.appendChild(s);
  }
}

// Cubic bezier helper
function bezier(t, p0, p1, p2, p3) {
  const u = 1 - t;
  return u*u*u*p0 + 3*u*u*t*p1 + 3*u*t*t*p2 + t*t*t*p3;
}

function flyRocket() {
  const rocket = document.getElementById('rocket-ship');
  if (!rocket) return;
  const FLIGHT = 13000; // ms per crossing
  const PAUSE = 4000;   // ms between flights
  let startTime = null;
  let flying = true;

  function frame(now) {
    if (!startTime) startTime = now;
    const sec = document.getElementById('sec-iss');
    const W = (sec ? sec.offsetWidth : window.innerWidth) + 280;
    const H = sec ? Math.min(sec.offsetHeight, 520) : 500;

    // Curved path control points (start off-screen left-low → arc up → exit right-high)
    const P = {
      x: [-160, W*0.30, W*0.62, W+120],
      y: [H*0.85, H*0.30, H*0.55, H*0.12]
    };

    if (flying) {
      let t = (now - startTime) / FLIGHT;
      if (t >= 1) { flying = false; startTime = now; rocket.style.opacity = '0'; requestAnimationFrame(frame); return; }
      const x = bezier(t, P.x[0], P.x[1], P.x[2], P.x[3]);
      const y = bezier(t, P.y[0], P.y[1], P.y[2], P.y[3]);
      // Direction for rotation (sample slightly ahead)
      const t2 = Math.min(1, t + 0.01);
      const x2 = bezier(t2, P.x[0], P.x[1], P.x[2], P.x[3]);
      const y2 = bezier(t2, P.y[0], P.y[1], P.y[2], P.y[3]);
      const angle = Math.atan2(y2 - y, x2 - x) * 180 / Math.PI;
      const fade = Math.min(1, t*12, (1-t)*12);
      rocket.style.opacity = fade.toFixed(2);
      rocket.style.transform = `translate(${x}px,${y}px) rotate(${angle}deg)`;
    } else {
      if (now - startTime >= PAUSE) { flying = true; startTime = now; }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function runLoadingScreen() {
  const screen = document.getElementById('loading-screen');
  const bar = document.getElementById('load-bar');
  const status = document.getElementById('load-status');
  if (!screen) return;
  const steps = [
    {p: 20, t: 'Calibrating star maps…'},
    {p: 45, t: 'Locating the Space Station…'},
    {p: 68, t: 'Charting planets &amp; moon…'},
    {p: 88, t: 'Fetching space weather…'},
    {p: 100, t: 'Ready for launch 🚀'},
  ];
  let i = 0;
  const tick = () => {
    if (i >= steps.length) {
      setTimeout(() => screen.classList.add('hidden'), 400);
      return;
    }
    bar.style.width = steps[i].p + '%';
    status.innerHTML = steps[i].t;
    i++;
    setTimeout(tick, 550);
  };
  tick();
}

window.addEventListener('load', () => {
  runLoadingScreen();
  scatterSparkles();
  flyRocket();
  requestLocation();
  renderEvents();
  // Home is the default active section — no heavy init needed.
  // ISS globe & star chart initialize lazily when those sections are opened.
});

window.addEventListener('resize', () => {
  if (globeInstance) {
    const c = document.getElementById('globe-container');
    globeInstance.width(c.offsetWidth).height(c.offsetHeight);
  }
  if (chartCanvas && chartInitialized) {
    const wrap = document.getElementById('star-canvas-wrap');
    chartCanvas.width = wrap.offsetWidth;
    chartCanvas.height = wrap.offsetHeight;
    drawStarChart();
  }
});

// ============================================================
// PWA — service worker registration + install prompt
// ============================================================
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW registration failed:', err));
  });
}

// Custom "Install app" button handling
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const btn = document.getElementById('install-btn');
  if (btn) btn.style.display = 'inline-flex';
});

function installApp() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  deferredInstallPrompt.userChoice.finally(() => {
    deferredInstallPrompt = null;
    const btn = document.getElementById('install-btn');
    if (btn) btn.style.display = 'none';
  });
}

window.addEventListener('appinstalled', () => {
  const btn = document.getElementById('install-btn');
  if (btn) btn.style.display = 'none';
});
