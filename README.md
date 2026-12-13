# SmartRide AI

A static, local-first fare prediction and comparison app.

## Fare prediction engine

The app uses three transparent layers:

1. **Published Hyderabad reference anchors**
   - Auto: Telangana's notified auto meter tariff is ₹30 for the first 1.6 km and ₹14 for each subsequent kilometre. The night tariff is 1.5× between 11 PM and 5 AM. This is a meter reference, not an app fare guarantee.
   - Bike: Uber's published Hyderabad average is ₹73 for a 19-minute Uber Bike ride. SmartRide uses it only as a broad market anchor.
   - Car: Uber's published Hyderabad average is ₹286 for a 35-minute Uber Go ride. SmartRide uses it only as a broad market anchor.

2. **Provider calibration from verified observations**
   - When the user ticks the calibration checkbox, entered app fares are stored locally with provider, category, city, route distance, estimated route duration and timestamp.
   - The model computes a robust median correction multiplier for each provider/category/city using saved observations.
   - Estimate ranges widen or narrow based on the observed spread and sample count.

3. **Decision scoring**
   - Balanced preference uses fare and pickup ETA when at least two provider ETAs are supplied.
   - Cheapest prioritizes price.
   - Fastest pickup prioritizes pickup ETA when enough ETAs are supplied; otherwise the app clearly falls back to price-led ranking.
   - Budget overruns receive a ranking penalty.

## Public reference sources\n\n- [Uber Hyderabad Bike average](https://www.uber.com/in/en/r/cities/taxi/moto-taxi/hyderabad-telangana-in/): ₹73 for an average 19-minute ride, as stated on the provider page.\n- [Uber Hyderabad Go average](https://www.uber.com/in/en/r/cities/taxi/hyderabad-telangana-in/): ₹286 for an average 35-minute ride, as stated on the provider page.\n- [Telangana Gazette, G.O. Ms. No. 46 (2 October 2026)](https://egazette.servantsofknowledge.in/details/in.gazette.telangana.2026-10-03.1792738317626/pdf/): notified auto-meter fare reference.\n- [Ola fare breakup](https://help.olacabs.com/support/dreport/205686842): explains base, distance, ride-time, peak and additional charges.\n- [Rapido Hyderabad](https://rapido.bike/Hyderabad/main-page): states that estimates depend on distance, time and vehicle option.\n\n## Important limitations

- Predictions are **not live provider quotes**. Uber's published average anchors are not Ola or Rapido price cards. Ola states that fares may include base, distance, ride-time, peak pricing, platform fees and other charges. Rapido says its estimates take distance, time and vehicle category into account. Dynamic pricing and discounts mean an exact app price cannot be inferred from a route alone.
- Provider-specific accuracy depends on verified observations. Before enough quotes are saved, estimates are low-confidence shared references. Outside Hyderabad, no public reference seed is used; local observations are required.
- Calibration data is stored only in the current browser's localStorage. It is not shared between users or devices. A shared model would need a consent-based backend and data-quality controls.
- SmartRide does not sign in to provider accounts, read private account screens, scrape other apps, or book rides.
- Route duration is a generic OpenStreetMap/OSRM driving estimate, not live traffic or provider pickup ETA.

## Local storage

- `smartride.history.v1`: recent comparisons.
- `smartride.geocode.v1`: cached location coordinates.
- `smartride.fare-observations.v1`: verified fare calibration observations (provider, category, city, fare and route metrics only; no pickup/destination names).

The old AI key and Settings panel have been removed. The GitHub Actions secret `SMART_RIDE_AI_KEY` is not used by GitHub Pages and may be deleted manually from repository Settings → Secrets and variables → Actions.


## Community fare confirmations

The comparison table includes a **“I confirmed the amount and it is correct”** action for fares entered as actual provider-app quotes. Other visitors can see the aggregate number of confirmations for a matching provider, city, vehicle category, fare, and approximate trip length/time. These are anonymous community self-reports—not provider verification and not proof that a fare is accurate. They are not automatically fed into the model or counted toward the 95% accuracy target.

The shared counter uses the optional Google Apps Script endpoint in `backend/google-apps-script/Code.gs`. This avoids Firebase and paid hosting, but it needs a one-time owner setup:

1. Open [Google Apps Script](https://script.google.com/) and create a project.
2. Copy `backend/google-apps-script/Code.gs` into the editor.
3. Run `setup()` once and approve the requested Google Sheets permission. This creates a private spreadsheet in the owner's Drive.
4. Choose **Deploy → New deployment → Web app**. Set **Execute as: Me** and **Who has access: Anyone**, then deploy.
5. Copy the web-app URL ending in `/exec` and set `COMMUNITY_API_URL` near the top of `app.js` to that URL.

Until the endpoint URL is configured, the button is visible but disabled and clearly says that shared confirmations need setup. The service stores no pickup/destination names, account details, or user names. It stores only one-way hashes of a random browser token to prevent repeat confirmations from that browser. Anonymous public submissions can still be manipulated, so the counter must remain a community signal—not a source of verified training labels.
