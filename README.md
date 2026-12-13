# SmartRide AI

A static, local-first ride comparison app for Uber, Ola and Rapido. Hosted on GitHub Pages.

## Current MVP

- Compare ride estimates entered by the user.
- Choose a priority: balanced value, cheapest, or fastest.
- Ask the user's OpenAI-compatible AI endpoint for a recommendation.
- Save the personal `mle_` key, endpoint and recent comparisons in browser localStorage.
- Fall back to transparent local scoring when no AI key is configured.
- No Firebase, database, account system or server-side key storage.

## Deploy

Enable GitHub Pages for the `main` branch, root folder. The app is static.

## Configure your AI

Open **Settings** in the app. The default endpoint is:

`https://complex-buddy-ai.lovable.app/functions/v1/public-ai-api`

Paste your personal `mle_` key and save. The browser sends it as `Authorization: Bearer <key>` and sends an OpenAI-compatible chat-completions request.

**Key safety:** the key is stored in localStorage on that browser and is visible to anyone who can access the browser profile or developer tools. Do not save it on a shared/public computer. For a public multi-user launch, put AI calls behind a backend that authenticates users and protects keys; never ship a shared secret in frontend code.

## Data and provider integrations

Ride estimates are manually entered in this MVP. SmartRide does not sign into, scrape, or read Uber/Ola/Rapido accounts, and does not fetch live fares or book rides. Use official partner APIs and explicit user authorization if/when those integrations become available.

The comparison and AI request layers are separate in `app.js`, so provider-specific estimate adapters and additional AI-compatible endpoints can be added without changing the comparison UI.

## Local data

- `smartride.aiKey`: personal AI key
- `smartride.endpoint`: AI endpoint
- `smartride.history.v1`: recent comparison history

Use the browser's site-data controls to clear all locally stored SmartRide data.


## Route estimates (prototype)

- The user explicitly clicks **Calculate real route**; the app geocodes each location with the public OpenStreetMap Nominatim service and requests a driving route from the public OSRM demo server.
- The route result supplies road distance and a generic driving-time estimate. It is **not** live traffic, pickup ETA, or a provider quote.
- Users still enter the fare and pickup ETA displayed in Uber, Ola, or Rapido. SmartRide does not scrape those apps or invent prices.
- Location lookup is request-based, not autocomplete, and cached in the browser. Public Nominatim is limited to one request per second for the entire app, requires attribution, and is intended for moderate user-triggered use. The OSRM demo server is best-effort and not a production SLA. For a public launch, move to a service you operate or a provider whose terms fit the app.
- Attribution: © OpenStreetMap contributors; routing by OSRM.

**GitHub Actions secret note:** `SMART_RIDE_AI_KEY` is not automatically available to GitHub Pages browser code. This static app currently uses the personal key entered in Settings and stores it in that browser's local storage. A server-side proxy is required to use a GitHub Actions secret without exposing it to visitors.
