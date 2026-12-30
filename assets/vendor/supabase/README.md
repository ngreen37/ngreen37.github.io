# supabase-js (vendored)

- **Version:** 2.121.0, the exact build jsDelivr served for `@2` on 2026-12-29.
- **File:** `supabase-2.121.0.js` is `dist/umd/supabase.js` from the npm tarball, unmodified (tarball integrity `sha512-SvsOszZw…AZavQ==`, as the registry lists it).
- **Loaded by:** `assets/js/pjcc-profile.js` (`SDK_URL`), `fan-art.md` (`SDK_URL`), `supabase-check.md` (script tag).
- **License:** MIT, see `LICENSE`.

## To update

1. `npm pack @supabase/supabase-js@<version>` in an empty folder, and unpack it.
2. Copy `package/dist/umd/supabase.js` here as `supabase-<version>.js`, and delete the old file.
3. Change the three loaders above and the version and hash in `tests/served.check.js`.
4. `npm run test:served`, then `npm run test:profile`.
