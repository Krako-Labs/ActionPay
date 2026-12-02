# Private judge preview export

Run `node export-judge-bundle.mjs /path/to/new-directory`, then in that directory run `node verify-bundle.mjs`, `node --test preview.test.mjs`, and `node preview.mjs`. Node.js 26 required. The output contains only a project-specific allowlist, instructions and SHA-256 manifest. Existing directories are rejected. The tests exercise a clean runtime and corrupted, missing, extra and symlinked files. The hashes detect accidental change, not authenticity.

This is fixture-only, loopback-only, no actual payment or trade. Network permission in the isolated test is not a network sandbox. No public deployment, license grant or submission. Shared contest-authored export pattern disclosed; organizer common-helper permission still unresolved.
