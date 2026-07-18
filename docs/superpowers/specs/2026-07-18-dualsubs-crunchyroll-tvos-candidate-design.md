# DualSubs.Crunchyroll tvOS Candidate Design

## Objective

Add a separately installable tvOS candidate module to the public `bluebearxv/DualSubs.Crunchyroll` repository. The candidate broadens Crunchyroll CDN matching from the confirmed iPhone ASS path to any `vod-*` CDN subdomain and supports textual ASS/SSA and WebVTT responses.

The existing iPhone module and script are stable production artifacts. They must remain byte-for-byte unchanged:

```text
DualSubs.Crunchyroll.srmodule
Scripts/Crunchyroll.Subtitle.response.js
```

The candidate is intentionally fail-open. Unknown formats, binary bodies, parsing failures, translation failures, and unsupported subtitle layouts must return the original response without disrupting playback.

## Evidence and Scope

Current packet captures establish that:

- iPhone Crunchyroll requests standalone English ASS files from `vod-fy-mod.crunchyrollcdn.com` under paths such as `/clean/subtitle-*-en-US-*.ass`;
- tvOS resolves and contacts the same `vod-fy-mod.crunchyrollcdn.com` CDN;
- tvOS first attempts QUIC/HTTP/3 and can fall back to TCP HTTP/2 or HTTP/1.1;
- the exact tvOS subtitle URL, response headers, manifest, and body have not yet been decrypted.

The first candidate therefore handles only standalone textual subtitle files. It must not modify HLS manifests, subtitle playlists, media segments, MP4, M4S, TS, or AAC.

## Deliverables

New production files:

```text
DualSubs.Crunchyroll.tvOS-Candidate.srmodule
Scripts/Crunchyroll.tvOS.Subtitle.response.js
```

New verification files:

```text
Tests/Crunchyroll.tvOS.Subtitle.response.test.js
Tests/fixtures/crunchyroll-tvos-sample.ass
Tests/fixtures/crunchyroll-tvos-sample.vtt
```

`README.md` will gain a clearly separated tvOS Candidate section. Existing stable tests remain in place and continue to run.

## Module Contract

The module metadata is:

```text
#!name=🍿️ DualSubs: Crunchyroll tvOS Candidate
#!desc=Crunchyroll tvOS ASS/WebVTT dual subtitles candidate
#!author=bluebearxv
```

The module uses two response rules. Both call the candidate script through its absolute jsDelivr URL, request the full response body with `requires-body=1` and `max-size=0`, and use a 60-second script timeout.

The ASS/SSA rule matches any HTTPS URL on a `vod-*` Crunchyroll CDN host whose path ends in `.ass` or `.ssa`, followed optionally by a query string. The WebVTT rule does the same for `.vtt` and `.webvtt`. Extension matching uses explicit upper/lower-case character classes instead of relying on unsupported regular-expression flags.

The rules do not require `subtitle` in the filename and do not restrict directory names. This covers `clean`, `subtitles`, `captions`, and currently unknown tvOS path layouts while still limiting interception to known textual suffixes.

The MITM section appends rather than replaces hostnames:

```text
[MITM]
hostname = %APPEND% *.crunchyrollcdn.com
```

## Runtime Constraints

The candidate script is a self-contained ES5-compatible Shadowrocket response script. It may use:

- `$request`
- `$response`
- `$httpClient`
- `$persistentStore`
- `$done`

It must not use `require`, `fetch`, Node.js file APIs, `Buffer`, npm packages, or dynamic remote imports.

The script keeps its cache and processed-response fingerprints under a tvOS-specific persistent-store namespace. It never reads or writes the stable module cache.

## Fail-Open Entry Validation

The unmodified response body is never reconstructed unless a supported format is positively identified and at least one translation succeeds.

The script exits with `$done({})` when:

- the body is absent or empty;
- the body contains NUL bytes or a suspicious concentration of binary control bytes;
- the format is unknown;
- the format parser cannot preserve the document safely;
- no eligible subtitle text exists;
- the response was already processed;
- an unexpected synchronous exception occurs.

Format detection order is:

1. request/response URL suffix;
2. case-insensitive `Content-Type` inspection;
3. textual body signatures.

ASS is recognized by `[Script Info]` or `[Events]` together with an Events `Dialogue:` record. WebVTT is recognized by an optional UTF-8 BOM followed by `WEBVTT`, or by a standard VTT timing line. URL and Content-Type hints never override the binary-body guard.

## Source-Language Detection

The script scans URL path segments and filenames case-insensitively, preferring the most specific language tag:

| URL tag | Google `sl` |
|---|---|
| `en-US`, `en-GB`, `en` | `en` |
| `ja-JP`, `ja` | `ja` |
| `es-419`, `es-ES`, other `es-*` | `es` |
| `pt-BR`, other `pt-*` | `pt` |
| `fr-FR`, other `fr-*` | `fr` |
| `de-DE`, other `de-*` | `de` |
| `it-IT`, other `it-*` | `it` |

Unrecognized URLs use `sl=auto`. The target is always `tl=zh-CN`.

Language tags are matched with path/filename boundaries so ordinary words containing `en`, `ja`, or another short code are not misclassified.

## Translation Pipeline

Eligible visible strings are deduplicated by the tuple:

```text
source language + target language + normalized visible text
```

The persistent cache uses the same tuple and a versioned tvOS-specific envelope. It stores only subtitle text, language codes, translations, and recency metadata. It never stores playback URLs, headers, cookies, tokens, or account data.

Google requests use:

```text
https://translate.googleapis.com/translate_a/single
client=gtx
sl=<detected language or auto>
tl=zh-CN
dt=t
q=<batched marker payload>
```

Each batch contains no more than 40 unique texts and produces an encoded URL no longer than approximately 5,000 characters. Batches run sequentially, and each `$httpClient.get` request uses a 30-second timeout. The existing exact begin/end marker validation is retained and adapted so crossed, missing, duplicated, or translated markers invalidate only that batch.

If one batch fails, only records belonging to that batch remain unchanged. Successful cache hits and successful batches may still be written back. The script never falls back to one request per subtitle line.

## ASS/SSA Parsing

The parser tracks sections and modifies only `Dialogue:` records in `[Events]`.

Within `[Events]`, the active `Format:` line determines the `Style` and `Text` field indexes. If no valid Format line exists, the parser uses the standard ten-field layout:

```text
Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
```

Comma preservation is mandatory. When `Text` is the final declared field, the parser splits only the metadata portion and treats the complete remainder as Text. If a nonstandard Format places fields after Text, an unescaped comma makes lossless parsing ambiguous; that Dialogue is left unchanged rather than guessed.

The original Dialogue prefix, metadata spacing, timing, style, name, margins, effect, and original text remain unchanged. Chinese is appended as:

```text
original text\NChinese translation
```

Before translation, visible text extraction:

- removes ASS override blocks `{...}` from the Google input;
- excludes vector drawing spans enabled by `\p1` or higher until `\p0`;
- converts `\N` and `\n` to spaces or normalized line separation;
- converts `\h` to a normal space;
- does not send style controls to Google.

The untouched original preserves `\N`, `\n`, `\h`, italics, bold, positioning, drawing commands, and every override tag.

Styles skipped case-insensitively are:

```text
Signs
Sign
OP
ED
Song
Karaoke
```

Normal dialogue styles such as `Default`, `Main`, `Main - Italics`, `Flashback`, and `Narrator` remain eligible.

## WebVTT Parsing

The WebVTT parser preserves the UTF-8 BOM, line endings, `WEBVTT` header metadata, cue identifiers, timing lines, cue settings, and original cue payload lines.

The parser recognizes and leaves these block types untouched:

- `NOTE`
- `STYLE`
- `REGION`

A cue begins at a valid timing line, optionally preceded by one identifier line, and ends at the following blank line or end of file. Cue settings after the end timestamp remain byte-for-byte unchanged.

For an eligible cue:

1. keep every original payload line unchanged;
2. strip HTML/WebVTT tags only from the Google input;
3. combine cleaned non-empty lines into one translation input;
4. append the Chinese translation as the final payload line.

The parser does not translate timestamps, identifiers, settings, comments, styles, regions, or tag-only cues.

## Duplicate-Processing Guard

The candidate does not add comments to ASS or NOTE blocks to avoid relying on unverified tvOS player tolerance.

After producing a modified subtitle, the script computes a deterministic lightweight fingerprint of the processed body and records it in the tvOS-specific persistent store. A later response whose body fingerprint is already recorded exits with `$done({})` and cannot receive another Chinese line.

The fingerprint list is versioned and bounded. If persistent storage is unavailable, the script remains fail-open but cannot guarantee duplicate detection across separate Shadowrocket invocations; this limitation is documented.

## Response Headers

When a body is modified, the script clones the response headers and removes `Content-Length` and `Content-Encoding` case-insensitively. It does not calculate Content-Length from JavaScript string length because UTF-8 byte length differs for Chinese text. Shadowrocket is allowed to regenerate transport framing.

The existing textual Content-Type is preserved. Output strings remain UTF-8 JavaScript text. Unknown or unmodified responses use `$done({})`, preserving the original body and headers exactly.

## Error Handling

The top-level runtime is guarded so unexpected exceptions call `$done({})`. Callback and JSON failures are contained per translation batch. Cache read/write failures are ignored. No failure path returns an empty body or a partially reconstructed document.

When some translations succeed and others fail, the script rebuilds from the original parsed lines and adds Chinese only to records with validated translations.

## Testing

The existing 12 stable tests continue to run unchanged. A separate candidate harness evaluates only `Scripts/Crunchyroll.tvOS.Subtitle.response.js` with mocked Shadowrocket globals.

Candidate coverage includes at least:

1. module metadata, `%APPEND%`, separate ASS/VTT rules, body requirements, and candidate script URL;
2. arbitrary `vod-*` ASS URL;
3. ASS query string and uppercase extension;
4. ASS filename without `subtitle`;
5. `en-US` detection;
6. `ja-JP` detection;
7. unknown language using `sl=auto`;
8. Format-driven ASS Text parsing with embedded commas;
9. ASS `\N` preservation;
10. ASS override-tag preservation and cleaning;
11. all configured sign/song style filters;
12. ordinary dialogue style translation;
13. standalone WebVTT;
14. multiline WebVTT cue translation;
15. cue identifier and settings preservation;
16. NOTE, STYLE, and REGION preservation;
17. Google batch failure preserving original records;
18. partial batch success without subtitle loss;
19. binary/unknown response fail-open;
20. processed-body fingerprint preventing duplicate output;
21. case-insensitive removal of Content-Length and Content-Encoding after modification;
22. non-target m3u8/media URLs not matching either module rule;
23. independent language-aware cache keys;
24. batch count and encoded URL size bounds.

Verification commands are:

```bash
deno task test
deno check Scripts/Crunchyroll.Subtitle.response.js
deno check Scripts/Crunchyroll.tvOS.Subtitle.response.js
deno task test:live
```

The live smoke test verifies current Google endpoint structure and marker survival. Deterministic ASS, WebVTT, language, failure, and header assertions use mocked responses.

## README and True-Device Procedure

README adds a candidate URL and clearly labels it experimental:

```text
https://cdn.jsdelivr.net/gh/bluebearxv/DualSubs.Crunchyroll@main/DualSubs.Crunchyroll.tvOS-Candidate.srmodule
```

The procedure instructs the user to:

1. keep DualSubs Universal enabled if needed;
2. temporarily disable the stable `DualSubs.Crunchyroll` module to prevent double-processing ASS;
3. enable the tvOS Candidate module;
4. keep HTTPS decryption enabled and trust the relevant CA;
5. confirm `*.crunchyrollcdn.com` is present in MITM hostnames;
6. force-quit and reopen Crunchyroll;
7. select English or Japanese subtitles;
8. play the same episode for at least 60 seconds.

If Chinese appears, the user records whether the matched source was ASS or VTT. If no rule is triggered, the result is reported as “tvOS did not hit a standalone ASS/VTT candidate rule”; it is not automatically classified as a script failure. The next phase would inspect and support HLS subtitle playlists using real manifests.

## Publishing and Isolation

After all checks pass, the candidate files, tests, fixtures, README update, design, and implementation plan are committed and pushed to `main`. The stable module and stable script are verified byte-for-byte against commit `bf16560` before push.

Published URLs are:

```text
https://cdn.jsdelivr.net/gh/bluebearxv/DualSubs.Crunchyroll@main/DualSubs.Crunchyroll.tvOS-Candidate.srmodule
https://raw.githubusercontent.com/bluebearxv/DualSubs.Crunchyroll/main/DualSubs.Crunchyroll.tvOS-Candidate.srmodule
https://raw.githubusercontent.com/bluebearxv/DualSubs.Crunchyroll/main/Scripts/Crunchyroll.tvOS.Subtitle.response.js
```

Before staging, tracked candidates are scanned for credentials, cookies, bearer tokens, private keys, packet captures, databases, and unrelated local artifacts. Private capture/report directories and `.DS_Store` are excluded. Only this public repository is affected; no other repository visibility changes.

## Acceptance Criteria

The candidate is ready to publish when:

- the existing stable module and script are byte-for-byte unchanged;
- module rules cover case-insensitive standalone ASS/SSA and VTT/WebVTT files on all `vod-*` Crunchyroll CDN hosts;
- m3u8 and media segments cannot match;
- ASS and WebVTT output preserves original structure and appends only validated Chinese translations;
- source-language detection and language-aware caching work for the specified tags;
- batches are bounded, sequential, and fail independently;
- unknown or binary responses remain untouched;
- repeated processed responses do not gain duplicate Chinese lines when persistent storage is available;
- modified responses remove stale length and encoding headers;
- all stable and candidate tests, syntax checks, and the Google live smoke test pass;
- the reviewed files are pushed to `main` and the three published URLs return the expected content.
