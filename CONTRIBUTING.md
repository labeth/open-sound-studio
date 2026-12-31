# Contributing

## Provenance (non-negotiable)

- Every fact on the hardware or a protocol names the kind of its origin: public manual (with the section),
  specification (with the section), measured on a unit, seen in the maker's firmware, package or program, own choice,
  or origin not known any more. Nobody guesses one (ADR-SND-FACT-ORIGINS).
- Code is ours or from GPL-3-compatible sources (see "Dependencies and licences"), with the
  licence and origin recorded in `docs/third-party.md`.
- Algorithms from papers and public descriptions are fine (cite them).
- No vendor models, IRs, parameters, names or data; no third-party captures or IRs in
  the repository. Test content is generated or trained by us.
- The optional HX Stomp RAM-run compatibility layer (`builder/src/stomp/`, `src/lib/ramrun.ts`,
  adapted from GPL-3.0-or-later `hxtra`) stores only structural 3.80.0 offsets and checksums needed
  to locate and patch the user's own `.hxf` locally in the browser; no vendor firmware bytes,
  models, IRs, or model names are committed to the repository.
- File formats of open projects (e.g. the NAM model JSON) are read for interoperability; cite
  the format's public documentation.

## Dependencies and licences

This repository is GPL-3.0-or-later. Third-party code may be used under any licence that GPLv3 can
include (ADR-SND-GPL-COMPATIBLE-CODE): permissive (MIT, BSD, Apache-2.0, ISC, zlib, CC0, ...), MPL-2.0,
LGPL, GPL-3.0 and GPL-2.0 "or later"; AGPL-3.0 only by a decision of its own. Not usable: GPL-2.0-only,
non-commercial or unlicensed code, "free for personal use" content. `cargo deny` checks the crates. Record every imported piece in
`docs/third-party.md` (name, version, licence, origin, files) and keep its copyright notices.

## Conventions

- Rust stable, `cargo fmt`, `cargo clippy -D warnings`, `cargo test` green at every step.
- Every cross-repository architectural choice is recorded in the family model (`open-helixlt/model/decisions.yml`)
  or the relevant sibling repository's decision log.
- Comments hold durable reasons, not progress notes or dates.
