/* CityPool — seeded demo data (hackathon scope: mock personas, no live backend).
 *
 * Routes are hand-drawn polylines along real Budapest corridors. Every route is
 * built as  homeLeg → city spine → destLeg  so that commutes from the same part
 * of town naturally share segments — which is what the overlap score measures.
 */

// Shared east–west spine: Örs vezér tere → Keleti → Astoria → Szabadság híd
const SPINE_EAST = [
  [47.5031, 19.1370], // Örs vezér tere
  [47.5005, 19.1080], // Kerepesi út
  [47.5002, 19.0830], // Keleti pályaudvar
  [47.4966, 19.0700], // Rákóczi út
  [47.4941, 19.0600], // Astoria
  [47.4870, 19.0570], // Kálvin tér
  [47.4820, 19.0555], // Szabadság híd (Pest side)
];

// North–south spine on the Pest side: Újpalota → Hungária krt → Boráros tér
const SPINE_SOUTH = [
  [47.5430, 19.1230], // Újpalota
  [47.5230, 19.1050], // Hungária körút N
  [47.5000, 19.0980], // Hungária körút / Kerepesi
  [47.4830, 19.0790], // Könyves Kálmán krt
  [47.4760, 19.0640], // Boráros tér
];

const HOMES = [
  { id: 'rakosmente', name: 'Rákosmente (XVII.)',  point: [47.4790, 19.2620],
    leg: [[47.4790, 19.2620], [47.4900, 19.2200], [47.4980, 19.1750], SPINE_EAST[0]] },
  { id: 'kispest',    name: 'Kispest (XIX.)',      point: [47.4520, 19.1420],
    leg: [[47.4520, 19.1420], [47.4650, 19.1150], [47.4760, 19.0980], [47.4830, 19.0790]] },
  { id: 'obuda',      name: 'Óbuda (III.)',        point: [47.5420, 19.0400],
    leg: [[47.5420, 19.0400], [47.5250, 19.0380], [47.5100, 19.0400], [47.4980, 19.0450]] },
  { id: 'ujpalota',   name: 'Újpalota (XV.)',      point: [47.5430, 19.1230],
    leg: [SPINE_SOUTH[0], SPINE_SOUTH[1], SPINE_SOUTH[2]] },
  { id: 'csepel',     name: 'Csepel (XXI.)',       point: [47.4310, 19.0710],
    leg: [[47.4310, 19.0710], [47.4520, 19.0680], [47.4680, 19.0620], [47.4760, 19.0640]] },
];

const DESTS = [
  { id: 'bme',      name: 'BME — Q building',          point: [47.4735, 19.0600],
    leg: [[47.4820, 19.0555], [47.4780, 19.0560], [47.4735, 19.0600]] },
  { id: 'elte',     name: 'ELTE Lágymányos campus',    point: [47.4740, 19.0620],
    leg: [[47.4820, 19.0555], [47.4770, 19.0580], [47.4740, 19.0620]] },
  { id: 'corvinus', name: 'Corvinus University',       point: [47.4860, 19.0590],
    leg: [[47.4941, 19.0600], [47.4900, 19.0595], [47.4860, 19.0590]] },
  { id: 'infopark', name: 'Infopark (office district)', point: [47.4700, 19.0590],
    leg: [[47.4820, 19.0555], [47.4750, 19.0570], [47.4700, 19.0590]] },
];

/* How each home reaches the destination leg. Eastern homes ride the east spine;
 * the rest connect through their own leg (already ending near the river). */
function buildRoute(homeId, destId) {
  const home = HOMES.find(h => h.id === homeId);
  const dest = DESTS.find(d => d.id === destId);
  let mid = [];
  if (homeId === 'rakosmente') mid = SPINE_EAST.slice(1);          // leg ends at Örs
  if (homeId === 'ujpalota')   mid = [SPINE_SOUTH[3], SPINE_SOUTH[4], [47.4790, 19.0580]];
  if (homeId === 'kispest')    mid = [[47.4760, 19.0640], [47.4790, 19.0580]];
  if (homeId === 'csepel')     mid = [[47.4790, 19.0580]];
  if (homeId === 'obuda')      mid = [[47.4941, 19.0600], [47.4870, 19.0570]];
  return dedupe([...home.leg, ...mid, ...dest.leg]);
}

function dedupe(pts) {
  return pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
}

/* Seeded driver personas. `verified` = campus/workplace e-mail confirmed —
 * the trust model that came out of the interviews (slide 3). */
const DRIVERS = [
  {
    id: 'david', name: 'Dávid K.', age: 23, initials: 'DK', color: '#2C5F2D',
    tagline: 'MSc student, Faculty of Transportation Engineering',
    verified: 'BME campus e-mail', ridesShared: 118, rating: 4.9, seats: 3,
    departs: '07:20', arrives: '07:55', car: 'Suzuki Swift · grey',
    route: buildRoute('rakosmente', 'bme'),
    days: ['Mo', 'Tu', 'We', 'Th', 'Fr'],
  },
  {
    id: 'reka', name: 'Réka S.', age: 28, initials: 'RS', color: '#50808E',
    tagline: 'Software engineer at Infopark',
    verified: 'Workplace e-mail', ridesShared: 74, rating: 4.8, seats: 2,
    departs: '07:30', arrives: '08:05', car: 'Toyota Yaris · blue',
    // Lives near Örs vezér tere, rides the east spine into Infopark
    route: dedupe([...SPINE_EAST, [47.4750, 19.0570], [47.4700, 19.0590]]),
    days: ['Mo', 'Tu', 'Th', 'Fr'],
  },
  {
    id: 'tamas', name: 'Tamás B.', age: 35, initials: 'TB', color: '#B85042',
    tagline: 'Lab technician, ELTE',
    verified: 'Workplace e-mail', ridesShared: 41, rating: 4.7, seats: 3,
    departs: '07:10', arrives: '07:50', car: 'Škoda Octavia · white',
    // Újpalota → Keleti, then downtown along the east spine to ELTE
    route: dedupe([
      SPINE_SOUTH[0], SPINE_SOUTH[1], SPINE_SOUTH[2],
      ...SPINE_EAST.slice(2),
      [47.4770, 19.0580], [47.4740, 19.0620],
    ]),
    days: ['Mo', 'We', 'Fr'],
  },
  {
    id: 'lilla', name: 'Lilla V.', age: 25, initials: 'LV', color: '#6D2E46',
    tagline: 'PhD student, Corvinus',
    verified: 'Campus e-mail', ridesShared: 29, rating: 4.9, seats: 2,
    departs: '07:40', arrives: '08:10', car: 'VW Polo · red',
    route: buildRoute('kispest', 'corvinus'),
    days: ['Tu', 'We', 'Th'],
  },
  {
    id: 'gergo', name: 'Gergő M.', age: 30, initials: 'GM', color: '#1C7293',
    tagline: 'Nurse, weekday early shift',
    verified: 'Workplace e-mail', ridesShared: 63, rating: 4.6, seats: 3,
    departs: '06:50', arrives: '07:25', car: 'Ford Focus · black',
    route: buildRoute('csepel', 'infopark'),
    days: ['Mo', 'Tu', 'We', 'Th', 'Fr'],
  },
];

// Seeded weekly CO₂ savings (kg) for the dashboard chart — one semester so far.
const WEEKLY_CO2 = [3.2, 6.1, 5.8, 7.4, 6.9, 8.2, 7.7, 9.0, 8.6, 9.4];

const CO2_G_PER_KM = 180; // g CO₂/km, average petrol passenger car (EEA fleet average)
const COMMUTE_DAYS_PER_YEAR = 200;
