# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

(Installable web app. A native iPhone wrapper is planned for the public launch; until then live data on iPhone runs in the Bluefy browser.)

## Users

- **Today:** Michael and his wife, one household, two cars (2017 Ford Explorer Platinum, 2011 Honda CR-V). Michael drives the product: he reads live data on test drives, logs service, reads trouble codes and asks for repair guides. He uses an iPhone (Bluefy for live data) and a Windows laptop (Chrome/Edge).
- **Next:** everyday car owners who are not mechanics ("rookies"): they own a cheap Bluetooth OBD-II adapter or are about to buy one, want to know what a warning light means, when service is due, and whether a repair is something they can do themselves. Households of up to 5 people share cars.

## Product Purpose

Make a non-mechanic confident about their own car: what it is doing right now, what it needs next, what a trouble code means, and how to fix it or what a shop should charge. Success: a new person gets from sign-up to seeing their own car's live data in under five minutes without help, and comes back for maintenance reminders.

## Positioning

One app that joins live OBD-II data, the car's own service manual (searchable, page by page), the household's service history and an AI repair guide built from that manual. Neighbouring apps do one of these (scanner apps, maintenance trackers, AI chat); WrenchRookie connects a code on the dashboard to the manual page and a step-by-step guide rated for DIY difficulty.

## Operating Context

- In the car: phone propped or held, engine running, adapter plugged in, glance-reading gauges and warnings. Bright daylight and night both happen.
- At home: laptop or phone, logging a service, scanning a mechanic's bill, reading a guide in the driveway or garage with dirty hands.
- Data: VIN, mileage, service records, fuel logs, drives with every sensor and GPS route, trouble-code scans with freeze frame, uploaded manual PDFs (up to ~1 GB), guides.

## Capabilities and Constraints

- Shipped (v2.1.0): Garage showroom home, car page, Maintenance with factory schedules (Explorer, CR-V, generic), Drive dashboard (live gauges, gauge picker, warnings, all sensors, demo mode), Drives with graphs, MPG history, Fix (repair guides, trouble codes with freeze frame and misfire check, manual search with page pictures), bill/estimate scanning, Car Scanner import, email+password sign-in, sync across devices.
- Planned (multi-user plan, not built): households with owner/member roles, invites, sign in with Apple/Google, email confirmation, 3-step onboarding (VIN, adapter check, goal), Free / Plus / Pro plans with server-side AI limits, upgrade sheet, usage meter, privacy (download / delete data, private GPS routes), branded emails, landing page.
- Web Bluetooth works only in Chrome/Edge on desktop/Android and Bluefy on iPhone. Safari and Firefox cannot connect.
- No dangerous features: no coding, service resets, airbag or bi-directional tests, tuning.
- Open decisions: tiers (three or two), prices, AI limits, iPhone app timing. Prices in the plan ($19.99/yr Plus, $7.99/mo or $59.99/yr Pro) are proposals, not approved.

## Brand Commitments

- Name: **WrenchRookie**, wordmark "Wrench" + orange "Rookie". Official URL wrenchrookie.vercel.app.
- Logo: glossy steel wrench with orange glasses and a navy graduation cap with gold tassel, on a navy tile. Brand colours from the logo: navy, steel blue (#6F8FB8), orange (#F26A12), gold.
- Michael chose (2026-12-04) a light, Apple-clean app: grey grouped background, white cards, orange accent, status shown as small dots, no helper text clutter. Showroom home with a big illustrated car picture.
- Car pictures: semi-realistic illustrated 3/4 renders on white.
- Voice: plain English for a driver, not a programmer; friendly, never cute at the expense of clarity.

## Evidence on Hand

- Real: Michael's two car renders (public/cars/), logo files (public/logo.svg, project files car-app/branding/wrenchrookie/), factory schedules, plain-English DTC library.
- Absent: no users, testimonials, ratings, press or usage numbers. Never invent them. No approved prices.

## Product Principles

1. Plain English first: every reading, code and limit says what it means for the driver.
2. Glanceable in the car, thorough at home.
3. Never empty: a new car gets a starting schedule and a next step on every screen.
4. Ask for money only at the moment of value (locked feature or used-up limit), never as nagging.
5. The household's data is theirs: private by default, easy to take or delete.

## Accessibility & Inclusion

Readable in a moving car and in sunlight: large numerals, high contrast, tap targets at least 44 px, status never by colour alone.
