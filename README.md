# SmartRide AI

A static ride-quote comparison app hosted on GitHub Pages.

## Current version

- Enter pickup and destination.
- Calculate a general road route using OpenStreetMap geocoding and OSRM routing.
- Enter fares and pickup ETAs checked by an eligible account holder in the provider apps.
- Rank the entered quotes locally using a transparent scoring model.
- Save recent comparisons and cached location lookups in browser localStorage.
- No AI API key, Settings panel, account sign-in, Firebase, or database.

## What it cannot do

SmartRide cannot sign in to Uber, Ola, or Rapido accounts, inspect private account screens, or automatically read fares from other apps. Provider deep links are not equivalent to account-data APIs. Uber's official documentation says deep links do not fetch fare estimates; estimate access requires an API integration. Ola's documented deep links are intended for approved affiliates and include partner attribution parameters. No public Rapido consumer fare-estimate API is documented in this app.

Do not store provider passwords, OTPs, session cookies, or account tokens in SmartRide. Use provider apps directly and have an eligible adult account holder check and enter quotes. Rapido's customer terms state that account registration requires the user to be 18 or older.

## Route services

The app uses user-triggered OpenStreetMap Nominatim searches and the public OSRM demo routing service. Route time is a generic driving estimate, not live traffic or a provider pickup ETA. The public services are rate-limited / best-effort and are not a production SLA. For a public launch, use a properly licensed and managed routing service.

Attribution: © OpenStreetMap contributors; routing by OSRM.

## Decision scoring

The local decision engine compares only the entered fare and pickup ETA:
- Balanced: 65% fare, 35% pickup ETA.
- Cheapest: 85% fare, 15% pickup ETA.
- Fastest pickup: 20% fare, 80% pickup ETA.
- A quote above the optional budget receives a score penalty.

Because the OpenStreetMap route-time estimate is shared across the providers, it is shown for context and is not used to rank one provider above another.

## Local data

- `smartride.history.v1`: recent comparisons.
- `smartride.geocode.v1`: cached location coordinates.

The old browser AI key and endpoint settings have been removed from the app code. The GitHub Actions secret `SMART_RIDE_AI_KEY`, if still present, is not used by GitHub Pages; remove it manually from repository Settings → Secrets and variables → Actions when convenient.
