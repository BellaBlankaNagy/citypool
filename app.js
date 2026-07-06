/* CityPool demo app — single user flow:
 * route entry → matches on map → confirm ride → impact dashboard.
 * Matching runs client-side against the seeded drivers in data.js. */

'use strict';

// ---------- geometry ----------

const R_EARTH = 6371000;

function haversine(a, b) {
  const toRad = d => d * Math.PI / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.sqrt(s));
}

function routeLengthKm(route) {
  let m = 0;
  for (let i = 1; i < route.length; i++) m += haversine(route[i - 1], route[i]);
  return m / 1000;
}

// Sample points every `step` metres along a polyline.
function samplePoints(route, step = 200) {
  const pts = [route[0]];
  let carry = 0;
  for (let i = 1; i < route.length; i++) {
    const seg = haversine(route[i - 1], route[i]);
    if (seg === 0) continue;
    let d = step - carry;
    while (d < seg) {
      const t = d / seg;
      pts.push([
        route[i - 1][0] + t * (route[i][0] - route[i - 1][0]),
        route[i - 1][1] + t * (route[i][1] - route[i - 1][1]),
      ]);
      d += step;
    }
    carry = (seg + carry) % step;
  }
  return pts;
}

function distToSegment(p, a, b) {
  // Planar approximation is fine at city scale.
  const kx = Math.cos(p[0] * Math.PI / 180) * 111320;
  const ky = 110540;
  const px = (p[1] - a[1]) * kx, py = (p[0] - a[0]) * ky;
  const bx = (b[1] - a[1]) * kx, by = (b[0] - a[0]) * ky;
  const len2 = bx * bx + by * by;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2));
  return Math.hypot(px - t * bx, py - t * by);
}

function distToRoute(p, route) {
  let best = Infinity;
  for (let i = 1; i < route.length; i++) {
    best = Math.min(best, distToSegment(p, route[i - 1], route[i]));
  }
  return best;
}

/* Overlap score: share of the rider's route that lies within 500 m of the
 * driver's route. This is the number shown on each match card. */
function overlapScore(riderRoute, driverRoute) {
  const pts = samplePoints(riderRoute);
  const near = pts.filter(p => distToRoute(p, driverRoute) < 500).length;
  return near / pts.length;
}

// ---------- matching ----------

function minutesOf(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function findMatches(rider) {
  return DRIVERS
    .map(d => ({
      driver: d,
      overlap: overlapScore(rider.route, d.route),
      timeDiff: Math.abs(minutesOf(d.arrives) - minutesOf(rider.arrive)),
      sharedDays: d.days.filter(day => rider.days.includes(day)),
    }))
    .filter(m => m.overlap >= 0.25 && m.timeDiff <= 25 && m.sharedDays.length > 0)
    .sort((a, b) => b.overlap - a.overlap)
    .slice(0, 4);
}

// ---------- state ----------

const state = {
  rider: null,     // { homeId, destId, arrive, days, route, km }
  matches: [],
  confirmed: null, // one of state.matches
};

// ---------- navigation ----------

const STEPS = ['route', 'matches', 'confirm', 'dashboard'];

function show(step) {
  STEPS.forEach(s => {
    document.getElementById('screen-' + s).classList.toggle('active', s === step);
  });
  const reached = STEPS.indexOf(step);
  document.querySelectorAll('#stepper li').forEach((li, i) => {
    li.classList.toggle('active', i === reached);
    li.classList.toggle('done', i < reached);
  });
  if (step === 'matches' && map) {
    // The map div has zero size while hidden — recompute, then re-fit.
    setTimeout(() => {
      map.invalidateSize();
      if (state.bounds) map.fitBounds(state.bounds.pad(0.2));
    }, 0);
  }
}

document.querySelectorAll('[data-goto]').forEach(btn => {
  btn.addEventListener('click', () => show(btn.dataset.goto));
});

// ---------- step 1 · route form ----------

const homeSel = document.getElementById('home');
const destSel = document.getElementById('dest');
HOMES.forEach(h => homeSel.add(new Option(h.name, h.id)));
DESTS.forEach(d => destSel.add(new Option(d.name, d.id)));

document.querySelectorAll('#days .day').forEach(btn => {
  btn.addEventListener('click', () => btn.classList.toggle('on'));
});

document.getElementById('route-form').addEventListener('submit', e => {
  e.preventDefault();
  const days = [...document.querySelectorAll('#days .day.on')].map(b => b.textContent);
  if (days.length === 0) {
    alert('Pick at least one commute day.');
    return;
  }
  const route = buildRoute(homeSel.value, destSel.value);
  state.rider = {
    homeId: homeSel.value,
    destId: destSel.value,
    arrive: document.getElementById('arrive').value,
    days,
    route,
    km: routeLengthKm(route),
  };
  state.matches = findMatches(state.rider);
  renderMatches();
  show('matches');
});

// ---------- step 2 · matches ----------

let map = null;
let mapLayers = [];

function initMap() {
  map = L.map('map').setView([47.4925, 19.09], 12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors',
  }).addTo(map);
}

function renderMatches() {
  if (!map) initMap();
  mapLayers.forEach(l => map.removeLayer(l));
  mapLayers = [];

  const home = HOMES.find(h => h.id === state.rider.homeId);
  const dest = DESTS.find(d => d.id === state.rider.destId);

  const riderLine = L.polyline(state.rider.route, { color: '#1f2933', weight: 5, opacity: 0.9 });
  const homeMark = L.marker(home.point).bindPopup('Home — ' + home.name);
  const destMark = L.marker(dest.point).bindPopup(dest.name);
  [riderLine, homeMark, destMark].forEach(l => { l.addTo(map); mapLayers.push(l); });

  state.matches.forEach(m => {
    const line = L.polyline(m.driver.route, {
      color: m.driver.color, weight: 4, opacity: 0.75, dashArray: '8 6',
    }).bindPopup(`${m.driver.name} — ${Math.round(m.overlap * 100)}% overlap`);
    line.addTo(map);
    mapLayers.push(line);
  });

  state.bounds = riderLine.getBounds();
  map.fitBounds(state.bounds.pad(0.2));

  document.getElementById('matches-summary').textContent =
    state.matches.length > 0
      ? `${state.matches.length} neighbours drive a route overlapping yours ` +
        `(${state.rider.km.toFixed(1)} km, arrive by ${state.rider.arrive}). ` +
        `Sorted by route overlap.`
      : 'No overlapping commutes found for this route and time — try a different arrival time.';

  const list = document.getElementById('match-list');
  list.innerHTML = '';
  state.matches.forEach((m, i) => {
    const li = document.createElement('li');
    li.className = 'match-card';
    li.innerHTML = `
      <span class="avatar" style="background:${m.driver.color}">${m.driver.initials}</span>
      <span class="match-info">
        <strong>${m.driver.name}</strong>
        <small>${m.driver.tagline}</small>
        <small>Arrives ${m.driver.arrives} · ${m.sharedDays.join(' ')} · ${m.driver.seats} seats</small>
      </span>
      <span class="overlap">
        <b>${Math.round(m.overlap * 100)}%</b>
        <small>overlap</small>
      </span>`;
    li.addEventListener('click', () => { renderConfirm(m); show('confirm'); });
    if (i === 0) li.classList.add('best');
    list.appendChild(li);
  });
}

// ---------- step 3 · confirm ----------

function renderConfirm(m) {
  const d = m.driver;
  const sharedKm = state.rider.km * m.overlap;
  const co2PerTripKg = sharedKm * CO2_G_PER_KM / 1000;
  document.getElementById('confirm-card').innerHTML = `
    <button class="btn ghost back" data-back>← All matches</button>
    <div class="profile">
      <span class="avatar big" style="background:${d.color}">${d.initials}</span>
      <div>
        <h1>${d.name}, ${d.age}</h1>
        <p class="verified">✓ Verified — ${d.verified}</p>
        <p class="muted">${d.tagline}</p>
      </div>
    </div>
    <ul class="facts">
      <li><b>${Math.round(m.overlap * 100)}%</b><small>route overlap</small></li>
      <li><b>${d.ridesShared}</b><small>rides shared</small></li>
      <li><b>${d.rating} ★</b><small>rider rating</small></li>
      <li><b>${co2PerTripKg.toFixed(1)} kg</b><small>CO₂ saved / trip</small></li>
    </ul>
    <div class="ride-box">
      <p><b>Tomorrow ${d.departs}</b> — ${d.car}</p>
      <p class="muted">Picks you up near your route start, arrives ${d.arrives}.
         Recurring: ${m.sharedDays.join(', ')} — every week, no re-booking.</p>
    </div>
    <button class="btn primary big" data-confirm>Lock in this ride 🤝</button>`;

  document.querySelector('#confirm-card [data-back]')
    .addEventListener('click', () => show('matches'));
  document.querySelector('#confirm-card [data-confirm]')
    .addEventListener('click', () => {
      state.confirmed = m;
      renderDashboard();
      show('dashboard');
    });
}

// ---------- step 4 · dashboard ----------

function renderDashboard() {
  const m = state.confirmed;
  const sharedKm = state.rider.km * m.overlap;
  // One shared commute day = one solo round trip avoided (the deck's "≈200/year").
  const commuteDays = state.rider.days.length / 5 * COMMUTE_DAYS_PER_YEAR;
  const co2YearKg = sharedKm * 2 * commuteDays * CO2_G_PER_KM / 1000;

  document.getElementById('dash-lede').textContent =
    `You and ${m.driver.name} are one matched pair — ` +
    `about ${Math.round(commuteDays)} solo car trips avoided per year. ` +
    `One pair at a time, no miracles.`;

  const stats = [
    [sharedKm.toFixed(1) + ' km', 'shared per trip'],
    [(sharedKm * CO2_G_PER_KM / 1000).toFixed(1) + ' kg', 'CO₂ saved per trip'],
    [Math.round(co2YearKg) + ' kg', 'CO₂ saved per year'],
    [Math.round(co2YearKg / 21) + ' 🌳', 'tree-years of CO₂ uptake'],
  ];
  document.getElementById('stat-grid').innerHTML = stats
    .map(([v, l]) => `<div class="stat"><b>${v}</b><small>${l}</small></div>`)
    .join('');

  const max = Math.max(...WEEKLY_CO2);
  document.getElementById('chart').innerHTML = WEEKLY_CO2
    .map((v, i) => `
      <div class="bar-wrap">
        <div class="bar" style="height:${(v / max) * 100}%"><span>${v.toFixed(1)}</span></div>
        <small>W${i + 1}</small>
      </div>`)
    .join('');
}
