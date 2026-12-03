# Reimflow

## 2026-10 platform upgrade (payments excluded)

Reimflow now includes a persistent community service in `platform_api.py` with
SQLite accounts, secure session cookies, personal profiles, contributor points,
favorites, Flow Challenge personal scores, licensed audio uploads, account
deletion and data export, human approval queues, reports, per-user blocking,
and server-restricted administrator/tester roles. Browser UI integration is in
`platform.js` / `platform.css`. No fake rankings or beats are seeded.

Audio posts start **pending**, and community posts are not published to others
until approved. Users can see their own pending posts. The beat/audio storage
directory is persistent under the same mounted STRATO data volume.

Email verification and password reset are implemented but require SMTP settings
`REIMFLOW_SMTP_HOST`, `REIMFLOW_SMTP_PORT`, `REIMFLOW_SMTP_USER`,
`REIMFLOW_SMTP_PASSWORD` and `REIMFLOW_SMTP_FROM`. Without those settings,
account registration works in internal beta mode without verified email, so
do not open public production registration until email is configured.

The initial administrator is assigned via the server-only `role_admin.py`
operator command, never via username/email assumptions. No subscriptions,
checkout or payments are active; Premium is only planned.

Native mobile package scaffolding (Capacitor 8.5.1, stable) is present.
See `docs/MOBILE_RELEASE.md`. iOS/Android binaries are not shipped until
native microphone permissions, legal documents, store assets and real-device QA
are complete.

**Deployment dependency:** Merge the matching Publisher deploy workflow
update (Publisher PR #111) after this application PR. The old Publisher
deployment cannot serve the new backend module or audio files.



German-language rap rhyme and producer-community prototype. Live testing URL: **https://reimflow.smarbiz.sbs/**.

## Current functionality

- Hybrid phonetic rhyme search: indexed German IPA lookup for reliable word rhymes, compact AI assistance for sparse and unfamiliar queries, and independent review for creative or uncertain candidates. Verified results can appear progressively. AI assistance requires server-side `OPENAI_API_KEY`. See [source attribution and reproducible lexicon build](docs/RHYME_LEXICON.md).
- Rhyme validation / tester AI check (same API key)
- Syllable and part-of-speech filters, pronunciation hints and browser speech synthesis
- Persistent community submissions, human tester approval and verified point badges (server-backed)
- Moderated Beats and Samples archive with persistent, license-attested uploads
- Real rapper/producer accounts and profiles; Premium billing still disabled
- **Flow Challenge mini-game:** a 4-beat count-in followed by 16 timing targets over 4 bars, four selectable BPM presets (80/92/110/140), local Web Audio kick/snare/hi-hat, finger/spacebar rhythm tapping, optional microphone-onset mode (Beta), PERFECT/GOOD/OKAY/MISS timing, combo, score out of 100, local best-score record, and shareable result text. Open via the **Flow Game** navigation tab or homepage CTA.
- **Privacy:** microphone stream is analyzed transiently with Web Audio and never recorded, uploaded or saved. Mic onset analysis is experimental and can be distorted by background sound or metronome playback; headphones recommended. The score measures beat placement accuracy only, **not** musicality or rap skill. Game requires a browser with Web Audio; Mic Beta additionally needs microphone permission on HTTPS.
- **Rap Flow Analyse (Beta):** a separate tab in Flow Spiel. Select 4 or 8 bars, count in, record rap over a browser-generated beat, listen locally, and explicitly press "Mit KI auswerten" to upload the clip. The server uses OpenAI whisper-1 word timestamps and reports approximate word-onset alignment, longest pauses, estimated syllable density by bar, and density changes. No fabricated scores or verdict on artistic talent.
- **Audio privacy:** the microphone requires consent. Recordings remain local until explicit upload; Reimflow stores neither audio files nor transcripts on disk/in database. Uploaded audio is transmitted to OpenAI for transcription (their data processing terms apply). Server rate limits and a 4 MiB cap apply. Headphones recommended. Word and syllable timestamps are estimates, not precise phonetic analysis.
- Nine switchable designs: four fully functional comic editions (**Pop Comic**, **Street Graffiti**, **Graphic Novel**, **Clean Comic**) plus the five earlier themes.
- The four comic editions share the original `sonic-art` page mechanics and differ through `data-comic-style` in `comic-variants.css`. Pop uses `comic-flow.css`. Select editions from the theme menu or the quick switch on the home page.
- Selected design persists via `localStorage` (`reimflow_theme_v3`); no app API, search logic, account functionality or data persistence changed.

**Release caveat:** User accounts, community content, favorites and uploaded audio are persisted on the server. Email delivery remains conditional on SMTP configuration, and real-money payments are deliberately absent. Store publication additionally requires verified legal information, live moderation operations and physical-device QA.

## Hosting / deployment (STRATO)

- Host: `82.165.187.14` (shared STRATO host, also running A+ Publisher)
- Isolated source deployment under `/opt/reimflow` with separate Docker Compose services `web` (Nginx) and `api` (Python), constrained resources and persistent cache directory `/opt/reimflow/data`.
- HTTPS termination is provided by the **existing** Publisher Caddy service; no additional host listener on ports 80 or 443.
- The canonical Caddy route and the safe production deployment workflow are maintained in [hsdarestani/publisher](https://github.com/hsdarestani/publisher):
  - [Caddyfile](https://github.com/hsdarestani/publisher/blob/main/Caddyfile)
  - [Deploy Reimflow on STRATO](https://github.com/hsdarestani/publisher/blob/main/.github/workflows/reimflow-strato-deploy.yml)
- To publish future changes, run **Deploy Reimflow on STRATO (isolated)** from the Publisher repo Actions tab. The workflow reads current Reimflow `main` and verifies the live HTTPS website and `/api/health`.
- The GitHub Actions workflow in **this** repository validates source only. The former password-based Hetzner deployment was retired.

## Rights-gated intelligence — nine reference rappers (2026-11-12)

Ashkan's updated reference list: **Eko, Kollegah, Ali As, Sadiq,
Shindy, Bushido, Mo Trip (MoTrip), SSIO and Miami Yacine**.

Reimflow now has an operator-controlled, rights-gated ingestion and
context-retrieval pipeline in style_intelligence.py. It NEVER downloads
or scrapes lyrics. **The system starts with zero licensed tracks.**
Only independently licensed text may be imported.

The pipeline stores aggregate orthographic endings, approximate syllable
counts and line lengths, **not raw lyrics or lines**. These are weak
statistical hints, NOT phonetic rhyme judgments. Reimflow uses these hints
and query-specific feedback in its AI-assisted rhyme prompts, followed by a
phonetic and German-language quality gate. Reliable word matches use deterministic
lexical validation; creative or uncertain candidates require independent review.
Generating copied lyrics or close imitation of any specific artist is
not part of the feature.

After deploying the backend, check its status from /opt/reimflow:

    docker compose exec -T api python /app/style_intelligence.py status --db /var/lib/reimflow/reimflow.sqlite3

Example for a securely rights-cleared UTF-8 lyrics file (replace ALL
example metadata with the actual rights agreement and use only legally
authorized material):

    docker compose exec -T api python /app/style_intelligence.py ingest --db /var/lib/reimflow/reimflow.sqlite3 --file - --artist "Miami Yacine" --title "Approved track" --source-url "urn:internal-rights-register:record-123" --rights-ref "contract-123" --valid-until "2027-12-31" --rights-confirmed < /secure/local/approved-lyrics.txt

The input is streamed directly through stdin; no complete song text is
written to the application's persistent storage. Operator confirmation
does not automatically verify the legal contract. License withdrawal:

    docker compose exec -T api python /app/style_intelligence.py revoke --db /var/lib/reimflow/reimflow.sqlite3 --source-id YOUR_32_HEX_SOURCE_ID

The read-only endpoint /api/rhymes/context-status provides counts
without exposing lyrics. Logged-in users can vote only on
independently approved suggestions. Feedback is stored in their account
export, is deleted with their account, and informs future requests once
at least three votes exist for the query. This is retrieval-based
learning from feedback, NOT continuous retraining of model weights.

## Enable AI

Set the **Publisher** production GitHub Actions secret `OPENAI_API_KEY` (do not put the key in code, logs or chat), then rerun the Publisher **Deploy Reimflow on STRATO (isolated)** workflow.

Check `https://reimflow.smarbiz.sbs/api/health`. The JSON field `ai` must be `true` before live AI endpoints `/api/rhymes` and `/api/validate` can function. If the field is `false`, the browser still shows an offline demo/fallback but genuine AI search is unavailable.

## Phonetic corpus reprocessing and rare-query recovery

Empty searches are not persisted or deduplicated after completion. Rare foreign names may use explicitly labeled local pronunciation hypotheses; when all verified candidates are absent, one bounded alternative AI generation attempt passes through the same quality gates. Normal local searches do not call AI. A genuine lack of defensible rhymes remains possible and must never be disguised by invented words.

New rights-cleared imports derive nearby dictionary-attested end-rhyme relation counts. Retrieval is bounded to six relevant patterns supported by at least two active tracks. Neither raw lyrics nor word pairs are persisted. Previously imported tracks do not automatically contain these features. An operator may run the existing `lyrics_import_expanded.py` CLI with `--reprocess-existing --rights-ref <existing verified rights record> --review-due <YYYY-MM-DD> --rights-confirmed --source-terms-confirmed --dry-run` first, then omit `--dry-run` only with confirmed permission. The operation matches source IDs, title, artist and the exact original digest; changed or unavailable sources are skipped. It does not expand rights or modify existing song counts. The phonetic lexicon must be available. Verify rare-query quality and latency on an isolated environment before publication.
