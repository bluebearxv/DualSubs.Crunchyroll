# DualSubs.Crunchyroll Design

## Objective

Create a public, standalone GitHub repository named `DualSubs.Crunchyroll` that lets Shadowrocket intercept English Crunchyroll ASS subtitles and return bilingual English and Simplified Chinese ASS subtitles. The project must not modify or depend on DualSubs Universal.

## Deliverables

The repository will contain:

```text
DualSubs.Crunchyroll/
├── DualSubs.Crunchyroll.srmodule
├── Scripts/
│   └── Crunchyroll.Subtitle.response.js
├── Tests/
│   ├── fixtures/
│   │   └── crunchyroll-sample.ass
│   ├── Crunchyroll.Subtitle.response.test.js
│   └── google-live-smoke.js
├── docs/superpowers/
│   ├── plans/
│   └── specs/
├── README.md
├── LICENSE
└── deno.json
```

`Tests`, `deno.json`, and the design/plan documents support local verification only. The production module consists solely of the `.srmodule` file and the response script.

## Repository Visibility and Distribution

`bluebearxv/DualSubs.Crunchyroll` will be public because jsDelivr must read the repository without authentication. This exception applies only to this repository. No existing repository visibility will be changed, and other new repositories remain private by default.

The user-facing module URL will be:

```text
https://cdn.jsdelivr.net/gh/bluebearxv/DualSubs.Crunchyroll@main/DualSubs.Crunchyroll.srmodule
```

The module will use an absolute jsDelivr URL for its response script so Shadowrocket does not need to resolve a repository-relative path:

```text
https://cdn.jsdelivr.net/gh/bluebearxv/DualSubs.Crunchyroll@main/Scripts/Crunchyroll.Subtitle.response.js
```

## Shadowrocket Module

`DualSubs.Crunchyroll.srmodule` will contain Shadowrocket module metadata, a response-body script rule, and this MITM hostname:

```text
*.crunchyrollcdn.com
```

The response rule will match HTTPS URLs on `vod-fy-mod.crunchyrollcdn.com` whose path contains `subtitle-` and ends in `.ass`, allowing a query string after the extension. The rule will require the response body and invoke `Scripts/Crunchyroll.Subtitle.response.js` through its absolute jsDelivr URL.

## Runtime Architecture

The response script is one self-contained ES5-compatible file. Production code will use Shadowrocket APIs, including `$response.body`, `$httpClient.get`, `$persistentStore`, and `$done`. It will not import modules or use Node.js APIs.

Execution follows this pipeline:

1. Validate that `$response.body` is a non-empty ASS document.
2. Split the body into lines while remembering whether it uses LF or CRLF and whether it begins with a UTF-8 BOM.
3. Track ASS sections and inspect only `Dialogue:` lines inside `[Events]`.
4. Parse the ten ASS event fields without losing commas from the text field.
5. Filter ineligible events and deduplicate identical translation inputs.
6. Read cached translations and batch only cache misses.
7. Request Google Translate batches sequentially.
8. Rebuild eligible dialogue text as `original\Ntranslated`.
9. Restore the original line-ending style and BOM, then call `$done({ body: result })`.

On any unrecoverable parsing or translation error, the script returns the original response body. Translation failure must never prevent Crunchyroll playback.

## ASS Parsing and Preservation

Only lines beginning with `Dialogue:` inside `[Events]` are candidates. `[Script Info]`, `[V4+ Styles]`, styles, fonts, timing, positions, comments, attachments, and every other line remain byte-for-byte unchanged apart from the unavoidable whole-body return.

After removing the `Dialogue:` prefix, the parser splits the record on commas and requires at least ten fields. The first nine fields are metadata:

1. Layer
2. Start
3. End
4. Style
5. Name
6. MarginL
7. MarginR
8. MarginV
9. Effect

The text field is reconstructed with `fields.slice(9).join(",")`. This explicitly preserves commas contained in subtitle text. Rebuilding a modified dialogue line reuses the original first nine fields without normalizing them.

Events are skipped when:

- the style, after trimming and case folding, equals `signs`;
- the text is empty after removing ASS override tags and escapes.

The original subtitle text is never rewritten. The translated line is appended after the literal ASS line break `\N`. ASS override blocks such as `{\i1}`, `{\b1}`, positioning tags, drawing tags, and original `\N` breaks remain untouched in the English text.

For translation input, override blocks are removed from visible prose, `\N` becomes a real line break, and `\h` becomes a normal space. Formatting control codes are not sent to Google and cannot be corrupted by it. ASS vector drawing spans enabled by `\p1` or higher are excluded from translation until `\p0` disables drawing mode.

## Batched Translation

The Google endpoint is:

```text
https://translate.googleapis.com/translate_a/single
```

Each GET request uses `client=gtx`, `sl=en`, `tl=zh-CN`, and `dt=t`. Multiple deduplicated dialogue texts are packed into one request using deterministic boundary markers. Batches are limited by encoded URL length to avoid oversized GET requests.

The response parser must recover exactly one translated value per input marker. If a response loses or changes boundaries, that batch is treated as failed and its dialogue lines remain English-only. The runtime will not fall back to one network request per dialogue, because that would violate the batching requirement.

Requests are processed sequentially to avoid overwhelming Shadowrocket or the free Google endpoint. HTTP error callbacks and malformed JSON are handled without modifying the affected lines. The script relies on Shadowrocket's own request timeout because its callback API does not provide a portable cancellation mechanism.

## Cache

The script will use `$persistentStore` when available. Cache keys are derived from the normalized English translation input, and values contain only translated strings. Cache data will use a versioned JSON envelope and a fixed maximum number of entries; oldest entries are evicted when the limit is exceeded.

If persistent storage is unavailable or contains invalid JSON, the script continues with an empty in-memory cache. A cache failure must not affect subtitle playback. No cookies, headers, account details, or Crunchyroll URLs are stored.

## Testing

The production script will expose no Deno dependency. A Deno test harness will evaluate it in a sandboxed function with mocks for `$response`, `$httpClient.get`, `$persistentStore`, and `$done`.

Automated coverage will verify:

- module metadata, MITM hostname, URL matcher, and absolute script path;
- preservation of BOM, CRLF/LF endings, sections, styles, timestamps, and positioning data;
- correct `fields.slice(9).join(",")` behavior when dialogue text contains commas;
- filtering of `Signs`, empty text, and tag-only events;
- preservation of `\N`, italics, bold, and override tags;
- deduplication, multi-dialogue batching, persistent cache hits, and bounded cache size;
- graceful fallback for HTTP errors, malformed translation JSON, and damaged batch markers;
- the required sentence:

```text
Demon Emperor Arago once emerged from another world
恶魔皇帝阿拉戈曾经从另一个世界出现
```

The fixture will use the captured file `subtitle-494699-en-US-1767648112.ass` if it can be retrieved from an authorized or publicly reachable source. If the filename alone cannot resolve the CDN object, the fixture will be a minimal representative Crunchyroll ASS sample containing the confirmed sentence; README will state this limitation rather than claiming the complete remote file was tested.

A live smoke test will call the configured Google endpoint with a small batch and verify that the current response shape is accepted. Because machine translation wording can change, structural tests will use deterministic mocked translations, while the required Chinese wording will be asserted with a controlled fixture response.

## Documentation and Security

README will document purpose, compatibility, MITM certificate requirements, jsDelivr import URL, the Shadowrocket navigation path, cache behavior, limitations, troubleshooting, and removal. It will explain that subtitle text is sent to Google Translate and that playback falls back to the original subtitle if translation fails.

The repository will contain no secrets or generated credentials. Before publishing, tracked files will be scanned for tokens, passwords, private keys, cookies, database files, and unrelated local artifacts.

## Acceptance Criteria

The project is complete when:

- Shadowrocket can parse the module and resolve its script URL.
- MITM includes `*.crunchyrollcdn.com`.
- the script matcher covers the confirmed Crunchyroll ASS request pattern.
- eligible English dialogue becomes English plus Simplified Chinese without changing ASS metadata or original formatting;
- multiple dialogue entries are translated per HTTP request and repeated text uses the cache;
- translation and parsing failures return playable original ASS;
- automated tests pass and the Google endpoint passes a live smoke test;
- the public GitHub repository contains the reviewed source and license;
- the jsDelivr module URL returns the published module.
