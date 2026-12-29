# Load the sample trip into Firestore

You only need this to see the sample weekend on the real Firebase backend. The
demo at `/trip/demo` needs no seeding.

1. Start the emulators and leave them running: `npm run emulators`
2. In a second terminal, point the script at them and seed.

   macOS or Linux:

   ```bash
   export GCLOUD_PROJECT=tether-demo FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
   npm run seed
   ```

   Windows PowerShell:

   ```powershell
   $env:GCLOUD_PROJECT = "tether-demo"; $env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"
   npm run seed
   ```

3. Run `npm run dev`, open <http://localhost:5173/trip/nyc-weekend> and sign in
   as `demo-alex@demo.tether.local`, password `tether-demo-local-pass`. Sam,
   Jordan and Taylor work the same way. These accounts exist only in the emulator.

Seeding deletes the `nyc-weekend` trip and writes it again, so run it whenever
you want a clean start. Dates are always the coming weekend.

To seed a real project, set `GOOGLE_APPLICATION_CREDENTIALS` to a service account
file, leave `FIRESTORE_EMULATOR_HOST` unset, and run
`npm --prefix functions run seed`. The sample accounts are not created there.

The sample data lives in `functions/src/seed/fixtures.ts`, which both the seed
script and the in-browser demo import. After changing `shared/tripTypes.ts`, run
`npm run sync-types` to copy it into `functions/`.
