# Database

The mobile app uses Supabase Auth for account sign-in. Configure
`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the
legacy `EXPO_PUBLIC_SUPABASE_ANON_KEY`) in the mobile environment, and
`SUPABASE_URL` on the Flask API so it can verify account tokens.
For projects using legacy HS256 tokens, configure `SUPABASE_JWT_SECRET` on the
API only.

Set `SUPABASE_SECRET_KEY` only on the Flask API (for example, as a sensitive
Render environment variable). It lets the server store player progress and
serve opt-in public summaries; never put it in the mobile app. The API still
verifies each account's Supabase access token before reading or changing progress.

Run `002_profiles.sql`, `003_player_progress.sql`, and then
`004_profile_avatars.sql` in the Supabase SQL editor. Migration 002 creates
usernames and profiles for existing Auth users. Migration 003 adds opt-in public
profile visibility and durable account progress. Migration 004 adds a private
avatar bucket and per-user storage policies. Public player summaries receive
temporary photo links only for profiles with sharing enabled; the secret key
used to create those links stays on the Flask API.
The public profile endpoint exposes only a username, story and fragment summary,
and badges; it does not expose email addresses or discovery dates. Story names
are stored in Supabase Auth user metadata; guest story names are stored on-device.

Signed-in account progress is stored in Supabase. Local development and guest
progress continue to use the API's JSON progress file; guest progress is device-
specific. When the server secret is configured, existing account progress in
that JSON file is imported into Supabase on the account's next API request.
Achievement badges are calculated from collected fragments and completed
challenges. The mobile app stores the English/Romanian language preference
on-device and sends it to the API for localized story content.
Places now have multiple quiz questions: some have two, while richer Revolution
stops have three. A place awards its story fragment only after every question
there is solved; then the review shows all of that place’s questions and answers.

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
