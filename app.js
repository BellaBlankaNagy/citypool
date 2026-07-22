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

// ---------- amenities ----------

/* Ride features a driver offers / a rider cares about (the "extra comments"
 * idea from the board: suitcases, accessibility, pets). */
const AMENITIES = {
  luggage:    { icon: '🧳', label: 'Luggage space' },
  accessible: { icon: '♿', label: 'Step-free' },
  pet:        { icon: '🐾', label: 'Pet-friendly' },
};

function amenityTags(list) {
  return (list || [])
    .filter(a => AMENITIES[a])
    .map(a => `<span class="amenity" title="${AMENITIES[a].label}">${AMENITIES[a].icon} ${AMENITIES[a].label}</span>`)
    .join('');
}

// ---------- matching ----------

function minutesOf(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/* Match `self` (the user's own trip) against the other side of the marketplace.
 * Rider side matches against DRIVERS, driver side against RIDERS — the geometry
 * and thresholds are identical, only the pool and the arrival-time field differ.
 * Overlap is always the share of the *rider's* route the driver's route covers,
 * so the number means the same thing in both directions. Every match exposes a
 * uniform `person` (the counterpart) so the screens can render either side. */
function findMatches(self) {
  const driverSide = state.mode === 'driver';
  const pool = driverSide ? RIDERS : DRIVERS;
  return pool
    .map(p => ({
      person: p,
      overlap: driverSide
        ? overlapScore(p.route, self.route)
        : overlapScore(self.route, p.route),
      timeDiff: Math.abs(minutesOf(p.arrives || p.arrive) - minutesOf(self.arrive)),
      sharedDays: p.days.filter(day => self.days.includes(day)),
    }))
    .filter(m =>
      m.overlap >= 0.25 &&
      // "All day" flexible timing skips the ±25 min arrival window.
      (self.flexible || m.timeDiff <= 25) &&
      m.sharedDays.length > 0 &&
      // Every requested ride feature must be present on the match.
      (self.needs || []).every(a => (m.person.amenities || []).includes(a)))
    .sort((a, b) => b.overlap - a.overlap)
    .slice(0, 4);
}

// ---------- state ----------

const state = {
  mode: 'rider',   // 'rider' (find a driver) | 'driver' (offer seats)
  self: null,      // the user's own trip: { homeId, destId, arrive, days, seats, needs, flexible, route, km }
  matches: [],
  confirmed: null, // one of state.matches
  ratings: loadRatings(), // { [personId]: stars } — the "rate the driver" store
};

function loadRatings() {
  try { return JSON.parse(localStorage.getItem('citypool-ratings')) || {}; }
  catch (e) { return {}; }
}
function saveRatings() {
  try { localStorage.setItem('citypool-ratings', JSON.stringify(state.ratings)); } catch (e) { /* ok without persistence */ }
}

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

// Rider ↔ driver toggle: swaps the pool we match against and reveals the
// seats field. The form itself is otherwise the same on both sides.
const seatsField = document.getElementById('seats-field');
const modeCopy = {
  rider: { title: 'Set your route once',
    lede: 'Home, destination and your usual time. Thirty seconds — CityPool finds the neighbours already driving your way, every day.',
    submit: 'Find my ride buddies', amenities: 'Ride features you need (optional)' },
  driver: { title: 'Offer your empty seats',
    lede: 'You are already making this drive. Share your route and review the neighbours who have applied to ride along — you accept or decline each one, filling seats without adding cars.',
    submit: 'See who applied', amenities: 'Ride features you offer (optional)' },
};

function applyMode(mode) {
  state.mode = mode;
  document.querySelectorAll('#mode-toggle .mode').forEach(b => {
    b.classList.toggle('on', b.dataset.mode === mode);
  });
  seatsField.hidden = mode !== 'driver';
  document.getElementById('route-title').textContent = modeCopy[mode].title;
  document.getElementById('route-lede').textContent = modeCopy[mode].lede;
  document.getElementById('route-submit').textContent = modeCopy[mode].submit;
  document.getElementById('amenities-label').textContent = modeCopy[mode].amenities;
}

document.querySelectorAll('#mode-toggle .mode').forEach(btn => {
  btn.addEventListener('click', () => applyMode(btn.dataset.mode));
});

// Populate the amenity filter chips from the AMENITIES table, and toggle on click.
document.getElementById('amenities-filter').innerHTML = Object.entries(AMENITIES)
  .map(([id, a]) => `<button type="button" class="amenity-chip" data-amenity="${id}">${a.icon} ${a.label}</button>`)
  .join('');
document.querySelectorAll('#amenities-filter .amenity-chip').forEach(btn => {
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
  state.self = {
    homeId: homeSel.value,
    destId: destSel.value,
    arrive: document.getElementById('arrive').value,
    days,
    seats: state.mode === 'driver' ? Number(document.getElementById('seats').value) : null,
    needs: [...document.querySelectorAll('#amenities-filter .amenity-chip.on')].map(b => b.dataset.amenity),
    flexible: document.getElementById('flexible').checked,
    route,
    km: routeLengthKm(route),
  };
  state.matches = findMatches(state.self);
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

  const driverSide = state.mode === 'driver';
  document.getElementById('matches-title').textContent =
    driverSide ? 'Passengers who applied' : 'Neighbours going your way';
  const home = HOMES.find(h => h.id === state.self.homeId);
  const dest = DESTS.find(d => d.id === state.self.destId);

  const selfLine = L.polyline(state.self.route, { color: '#1f2933', weight: 5, opacity: 0.9 });
  const homeMark = L.marker(home.point).bindPopup('Home — ' + home.name);
  const destMark = L.marker(dest.point).bindPopup(dest.name);
  [selfLine, homeMark, destMark].forEach(l => { l.addTo(map); mapLayers.push(l); });

  state.matches.forEach(m => {
    const line = L.polyline(m.person.route, {
      color: m.person.color, weight: 4, opacity: 0.75, dashArray: '8 6',
    }).bindPopup(`${m.person.name} — ${Math.round(m.overlap * 100)}% overlap`);
    line.addTo(map);
    mapLayers.push(line);
  });

  state.bounds = selfLine.getBounds();
  map.fitBounds(state.bounds.pad(0.2));

  const summary = document.getElementById('matches-summary');
  if (state.matches.length === 0) {
    summary.textContent = driverSide
      ? 'No applications yet for this route and time — check back, or widen your days and arrival time.'
      : 'No overlapping commutes found for this route and time — try a different arrival time.';
  } else {
    const n = state.matches.length;
    const time = state.self.flexible ? 'any time (flexible)' : `arrive by ${state.self.arrive}`;
    const needsNote = state.self.needs.length
      ? ` · ${state.self.needs.map(a => AMENITIES[a].icon).join(' ')}`
      : '';
    summary.textContent = driverSide
      ? `${n} neighbour${n > 1 ? 's' : ''} applied to ride with you ` +
        `(${state.self.km.toFixed(1)} km, ${time}, ${state.self.seats} seats free${needsNote}). ` +
        `Accept or decline each — sorted by route overlap.`
      : `${n} neighbour${n > 1 ? 's' : ''} drive a route overlapping yours ` +
        `(${state.self.km.toFixed(1)} km, ${time}${needsNote}). ` +
        `Sorted by route overlap.`;
  }

  const list = document.getElementById('match-list');
  list.innerHTML = '';
  state.matches.forEach((m, i) => {
    const p = m.person;
    const meta = driverSide
      ? `Needs by ${p.arrive} · ${m.sharedDays.join(' ')} · ${p.ridesTaken} rides taken`
      : `Arrives ${p.arrives} · ${m.sharedDays.join(' ')} · ${p.seats} seats`;
    const li = document.createElement('li');
    li.className = 'match-card';
    const tags = amenityTags(p.amenities);
    li.innerHTML = `
      <span class="avatar" style="background:${p.color}">${p.initials}</span>
      <span class="match-info">
        <strong>${p.name}${driverSide ? ' <span class="applied-badge">applied</span>' : ''}</strong>
        <small>${p.tagline}</small>
        <small>${meta}</small>
        ${tags ? `<span class="amenities">${tags}</span>` : ''}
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
  const p = m.person;
  const driverSide = state.mode === 'driver';
  const sharedKm = state.self.km * m.overlap;
  const co2PerTripKg = sharedKm * CO2_G_PER_KM / 1000;

  // The middle fact and the ride summary are the only parts that differ by side.
  const midFact = driverSide
    ? `<li><b>${p.ridesTaken}</b><small>rides taken</small></li>`
    : `<li><b>${p.ridesShared}</b><small>rides shared</small></li>`;

  const rideBox = driverSide
    ? `<div class="ride-box">
         <p><b>${p.name} applied to join your ride</b></p>
         <p class="muted">Tomorrow ${state.self.arrive}, you're driving with ${state.self.seats} seat${state.self.seats > 1 ? 's' : ''} free.
            They'd board near your route and ride to ${DESTS.find(x => x.id === p.dest).name}.
            Recurring: ${m.sharedDays.join(', ')} — every week once you accept.</p>
       </div>`
    : `<div class="ride-box">
         <p><b>Tomorrow ${p.departs}</b> — ${p.car}</p>
         <p class="muted">Picks you up near your route start, arrives ${p.arrives}.
            Recurring: ${m.sharedDays.join(', ')} — every week, no re-booking.</p>
       </div>`;

  // Driver reviews an application → accept or decline. Rider requests the ride.
  const actions = driverSide
    ? `<div class="confirm-actions">
         <button class="btn ghost decline" data-decline>✕ Decline</button>
         <button class="btn primary accept" data-confirm>Accept application ✓</button>
       </div>`
    : `<button class="btn primary big" data-confirm>Lock in this ride 🤝</button>`;

  document.getElementById('confirm-card').innerHTML = `
    <button class="btn ghost back" data-back>← ${driverSide ? 'All requests' : 'All matches'}</button>
    <div class="profile">
      <span class="avatar big" style="background:${p.color}">${p.initials}</span>
      <div>
        <h1>${p.name}, ${p.age}</h1>
        <p class="verified">✓ Verified — ${p.verified}</p>
        <p class="muted">${p.tagline}</p>
        ${amenityTags(p.amenities) ? `<p class="amenities">${amenityTags(p.amenities)}</p>` : ''}
      </div>
    </div>
    <ul class="facts">
      <li><b>${Math.round(m.overlap * 100)}%</b><small>route overlap</small></li>
      ${midFact}
      <li><b>${p.rating} ★</b><small>${driverSide ? 'passenger rating' : 'rider rating'}</small></li>
      <li><b>${co2PerTripKg.toFixed(1)} kg</b><small>CO₂ saved / trip</small></li>
    </ul>
    ${rideBox}
    ${actions}`;

  document.querySelector('#confirm-card [data-back]')
    .addEventListener('click', () => show('matches'));
  document.querySelector('#confirm-card [data-confirm]')
    .addEventListener('click', () => {
      state.confirmed = m;
      renderDashboard();
      show('dashboard');
    });
  const declineBtn = document.querySelector('#confirm-card [data-decline]');
  if (declineBtn) declineBtn.addEventListener('click', () => {
    // Declining removes the applicant from the list and returns to the queue.
    state.matches = state.matches.filter(x => x !== m);
    renderMatches();
    show('matches');
  });
}

// ---------- step 4 · dashboard ----------

function renderDashboard() {
  const m = state.confirmed;
  const sharedKm = state.self.km * m.overlap;
  // One shared commute day = one solo round trip avoided (the deck's "≈200/year").
  // Match against the days both sides actually share, not the driver's whole week.
  const commuteDays = m.sharedDays.length / 5 * COMMUTE_DAYS_PER_YEAR;
  const co2YearKg = sharedKm * 2 * commuteDays * CO2_G_PER_KM / 1000;

  document.getElementById('dash-lede').textContent =
    (state.mode === 'driver'
      ? `You accepted ${m.person.name}'s ride request — you're one matched pair, `
      : `You and ${m.person.name} are one matched pair — `) +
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

  renderRating(m.person);
}

/* Rate the driver: five clickable stars, persisted per person in localStorage.
 * On the driver side `person` is the rider — rate the ride buddy either way. */
function renderRating(person) {
  const box = document.getElementById('rate-driver');
  const current = state.ratings[person.id] || 0;
  const stars = Array.from({ length: 5 }, (_, i) =>
    `<button type="button" class="star${i < current ? ' on' : ''}" data-star="${i + 1}" aria-label="${i + 1} star${i ? 's' : ''}">★</button>`).join('');
  box.innerHTML = `
    <p class="rate-title">Rate your ride with ${person.name}</p>
    <div class="stars" id="stars">${stars}</div>
    <p class="rate-note" id="rate-note">${current ? `You rated ${person.name} ${current}★ — thanks for the feedback!` : 'Tap a star to rate this ride buddy.'}</p>`;

  box.querySelectorAll('.star').forEach(btn => {
    btn.addEventListener('click', () => {
      const n = Number(btn.dataset.star);
      state.ratings[person.id] = n;
      saveRatings();
      renderRating(person);
    });
  });
}
