# Local database tests

Run the database and route/RLS suites against a disposable local Supabase stack:

```sh
npx supabase start
npx supabase db reset
npm run test:db
npm run test:integration
```

The integration config reads local credentials from `supabase status`; it does not use `.env.local` or a linked cloud project. The route suite seeds its own Corpus fixtures and removes its anonymous Persons and fixtures afterward.
