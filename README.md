# CityPool — hackathon demo app

*Your city is already going your way.*

A carpool buddy finder for the daily commute, built to match the
[CityPool pitch deck](../CityPool-pitch.pptx). Two symmetric flows through the
same four screens — pick a side with the toggle on the first screen:

1. **Enter your route** — home, destination, arrival time, commute days (one short form)
2. **See your matches** — neighbours on a Leaflet/OpenStreetMap map, sorted by route overlap
3. **Confirm the ride** — verified profile, recurring ride, one tap to lock in
4. **Watch impact grow** — CO₂ dashboard with per-trip, per-year and community numbers

### Rider side vs. driver side

- **🔍 I need a ride** — the rider looks for neighbours already *driving* their way.
- **🚗 I'm offering seats** — the driver shares their route (plus how many seats are
  free) and CityPool finds the neighbours who would *ride* along it.

Both sides run the same geometry: the overlap score is always the share of the
**rider's** route that lies within 500 m of the **driver's** route, so a match
means the same thing whichever side you start from.

## Run it

No build step, no backend. Either open `index.html` directly, or serve the folder
(needed if the browser blocks local `file://` scripts):

```
python -m http.server 8123
```

then open <http://localhost:8123>. Internet access is required for the
OpenStreetMap tiles and the Leaflet CDN.

## Demo script (matches the pitch)

Default form values are Anna's commute: **Rákosmente (XVII.) → BME, arrive 08:00,
Mo–Fr**. On the **rider side** this shows three matches — Dávid 100%, Réka 48%,
Tamás 32% — pick Dávid, lock in the ride, and land on the CO₂ dashboard.

Flip to the **driver side** with the same route and you offer 3 seats to the
riders going your way — Anna 100%, Bence 100%, Zsófi 39%, Nóra 34% — pick one and
offer the seat to reach the same dashboard from the driver's perspective.

### Extra options on the route form

- **More pickup points & destinations** — seven home neighbourhoods and six
  destinations to choose from.
- **Ride features** — filter matches by 🧳 luggage space, ♿ step-free, or
  🐾 pet-friendly; each match card and profile shows the features it offers.
- **Flexible hours (all day)** — tick it to drop the ±25 min arrival window and
  match ride buddies at any time.
- **Rate the driver** — after locking in, give your ride buddy 1–5 stars on the
  impact screen (saved in `localStorage`).

## What's real vs. mock (slide 7, honestly)

**Real:** the route form and rider/driver toggle, the map UI, the overlap-score
matching (computed live, client-side: share of the rider's route within 500 m of
the driver's route, plus arrival-time, shared-day and ride-feature filters), and
the CO₂ math (180 g CO₂/km, EEA average petrol car).

**Mock:** the five driver personas and the five rider personas, their
routes/ride history, and the weekly savings chart are seeded data in `data.js`.
There is no sign-up, no live backend, and "verified" badges are part of the
personas.

## Files

- `index.html` — the four screens and the stepper
- `app.js` — geometry (route sampling, overlap score), mode-aware matching, screen logic
- `data.js` — Budapest corridor polylines, homes/destinations, seeded drivers and riders
- `style.css` — Forest & Moss theme
