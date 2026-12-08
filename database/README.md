# Database

The mobile app uses Supabase Auth for account sign-in. Configure
`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the
legacy `EXPO_PUBLIC_SUPABASE_ANON_KEY`) in the mobile environment, and
`SUPABASE_URL` on the Flask API so it can verify account tokens.
For projects using legacy HS256 tokens, configure `SUPABASE_JWT_SECRET` on the
API only.

Run the migrations in order in the Supabase SQL editor. Migration 002 creates
the globally unique username profile table with row-level security and seeds
profiles for existing Auth users. Story names are stored in Supabase Auth user
metadata; guest story names are stored on the device.

The API currently stores story progress in its JSON progress file. Newly collected
fragments include a UTC discovery timestamp; older progress files remain readable
without timestamps. Achievement badges are calculated from collected fragments
and completed challenges. The mobile app stores the English/Romanian language
preference on-device and sends it to the API for localized story content.
Places now have multiple quiz questions: some have two, while richer Revolution
stops have three. A place awards its story fragment only after every question
there is solved; then the review shows all of that place’s questions and answers.
The PostgreSQL schema and seed data below are not yet wired into the API.

The new story trail identifies Maria Square with the opening of the 1989
Revolution; Mocioni Square is presented separately as part of historic Iosefin,
not as the Revolution's starting point. Content references:
[Timișoara 1989 Revolution Route](https://tm89tour.primariatm.ro/en),
[Maria Square](https://tm89tour.primariatm.ro/en/locations/maria-square), and
[Timișoara City Hall's Mocioni Square project](https://www.primariatm.ro/proiecte/regenerari-urbane/piata-mocioni).
The citywide story adds four official memorial-route stops outside the central
area: [Traian Bridge](https://tm89tour.primariatm.ro/en/locations/traian-bridge),
[Neptun Baths – Decebal](https://tm89tour.primariatm.ro/en/locations/neptun-baths-decebal),
[Martir’s Way](https://tm89tour.primariatm.ro/en/locations/martirs-way), and
[Heroes’ Cemetery](https://tm89tour.primariatm.ro/en/locations/hero-cemetery).
Their map coordinates follow the
[official route map](https://tm89tour.primariatm.ro/en/map).
