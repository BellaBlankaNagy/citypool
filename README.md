# CityPool — hackathon demo app

*Your city is already going your way.*

A carpool buddy finder for the daily commute, built to match the
[CityPool pitch deck](../CityPool-pitch.pptx). Single user flow, exactly as on
the demo slide:

1. **Enter your route** — home, destination, arrival time, commute days (one short form)
2. **See your matches** — neighbours on a Leaflet/OpenStreetMap map, sorted by route overlap
3. **Confirm the ride** — verified profile, recurring ride, one tap to lock in
4. **Watch impact grow** — CO₂ dashboard with per-trip, per-year and community numbers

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
Mo–Fr**. Submitting shows three matches — Dávid 100%, Réka 48%, Tamás 32% —
pick Dávid, lock in the ride, and land on the CO₂ dashboard.

## What's real vs. mock (slide 7, honestly)

**Real:** the route form, the map UI, the overlap-score matching (computed live,
client-side: share of your route within 500 m of a driver's route, plus arrival-time
and shared-day filters), and the CO₂ math (180 g CO₂/km, EEA average petrol car).

**Mock:** the five driver personas, their routes/ride history, and the weekly
savings chart are seeded data in `data.js`. There is no sign-up, no live backend,
and "verified" badges are part of the personas.

## Files

- `index.html` — the four screens and the stepper
- `app.js` — geometry (route sampling, overlap score), matching, screen logic
- `data.js` — Budapest corridor polylines, homes/destinations, seeded drivers
- `style.css` — Forest & Moss theme
