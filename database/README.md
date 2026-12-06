# Database

The mobile app uses Supabase Auth for account sign-in. Configure
`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in the mobile
environment, and `SUPABASE_URL` on the Flask API so it can verify account tokens.
For projects using legacy HS256 tokens, configure `SUPABASE_JWT_SECRET` on the
API only.

The API currently stores story progress in its JSON progress file. The PostgreSQL
schema and seed data below are not yet wired into the API.
