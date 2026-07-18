# DualSubs.Crunchyroll tvOS Candidate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish an isolated Shadowrocket tvOS candidate module that fail-open translates standalone Crunchyroll ASS/SSA and WebVTT subtitles into source-Chinese bilingual subtitles without changing the stable iPhone module or script.

**Architecture:** Add one independent `.srmodule`, one self-contained ES5 Shadowrocket script, dedicated fixtures, and a separate Deno test harness. The candidate detects text formats conservatively, parses ASS and WebVTT without changing original source lines, batches Google requests by language, uses a candidate-only cache and processed-body fingerprint store, and returns `$done({})` for unknown or unsafe input.

**Tech Stack:** Shadowrocket JavaScript APIs, ES5 JavaScript, Deno 2.8 built-in tests, Google Translate GTX endpoint, Git/GitHub, jsDelivr.

---

## File Map

Create:

```text
DualSubs.Crunchyroll.tvOS-Candidate.srmodule
Scripts/Crunchyroll.tvOS.Subtitle.response.js
Tests/Crunchyroll.tvOS.Subtitle.response.test.js
Tests/fixtures/crunchyroll-tvos-sample.ass
Tests/fixtures/crunchyroll-tvos-sample.vtt
```

Modify:

```text
.gitignore
README.md
```

Never modify:

```text
DualSubs.Crunchyroll.srmodule
Scripts/Crunchyroll.Subtitle.response.js
```

Their required Git blob hashes are:

```text
DualSubs.Crunchyroll.srmodule              6f777944581b3285d5e1d2b769a7ddecbd06634f
Scripts/Crunchyroll.Subtitle.response.js   e76c4b80cebefeb7c0e7df187c4680c8ba97a00d
```

### Task 1: Lock Stable Artifacts and Public-Repository Hygiene

**Files:**
- Modify: `.gitignore`
- Verify: `DualSubs.Crunchyroll.srmodule`
- Verify: `Scripts/Crunchyroll.Subtitle.response.js`

- [ ] **Step 1: Verify stable blob hashes before implementation**

Run:

```bash
test "$(git hash-object DualSubs.Crunchyroll.srmodule)" = "6f777944581b3285d5e1d2b769a7ddecbd06634f"
test "$(git hash-object Scripts/Crunchyroll.Subtitle.response.js)" = "e76c4b80cebefeb7c0e7df187c4680c8ba97a00d"
```

Expected: both commands exit 0 with no output.

- [ ] **Step 2: Extend repository ignores without removing capture protections**

Ensure `.gitignore` contains exactly these safety classes:

```gitignore
.DS_Store
captures/
reports/private/
analysis/private/
*.pcap
*.pcapng
*.mitm
*.flow
mitmproxy-ca*.pem
mitmproxy-ca*.p12
mitmproxy-ca*.cer
mitmproxy-ca*.mobileconfig
```

Keep the explanatory comments already present. Delete only the untracked `reports/.DS_Store` after `.DS_Store` is ignored.

- [ ] **Step 3: Verify private artifacts are ignored**

Run:

```bash
git check-ignore captures/2026-07-18/tvos-transparent-untrusted-ca.pcap
git check-ignore reports/private/tvos-crunchyroll-capture-report-2026-07-18.md
git check-ignore reports/.DS_Store
```

Expected: all three paths are printed and the command exits 0.

- [ ] **Step 4: Commit hygiene only**

```bash
git add .gitignore
git commit -m "chore: exclude private capture artifacts"
```

### Task 2: Add the Independent Shadowrocket Module Contract

**Files:**
- Create: `DualSubs.Crunchyroll.tvOS-Candidate.srmodule`
- Create: `Tests/Crunchyroll.tvOS.Subtitle.response.test.js`

- [ ] **Step 1: Write the failing module contract test**

Create the candidate test file with assertion helpers and this contract test:

```javascript
function assertMatch(actual, expected, message) {
  if (!expected.test(actual)) throw new Error(message || `${actual} did not match ${expected}`);
}

function assertEquals(actual, expected, message) {
  if (actual !== expected) throw new Error(message || `Expected ${JSON.stringify(actual)} to equal ${JSON.stringify(expected)}`);
}

Deno.test("tvOS candidate module is isolated and matches only standalone subtitle files", async () => {
  const text = await Deno.readTextFile("DualSubs.Crunchyroll.tvOS-Candidate.srmodule");
  assertMatch(text, /^#!name=🍿️ DualSubs: Crunchyroll tvOS Candidate$/m);
  assertMatch(text, /^#!desc=Crunchyroll tvOS ASS\/WebVTT dual subtitles candidate$/m);
  assertMatch(text, /^#!author=bluebearxv$/m);
  assertMatch(text, /^hostname = %APPEND% \*\.crunchyrollcdn\.com$/m);
  assertEquals((text.match(/type=http-response/g) || []).length, 2);
  assertEquals((text.match(/requires-body=1/g) || []).length, 2);
  assertEquals((text.match(/max-size=0/g) || []).length, 2);
  assertEquals((text.match(/timeout=60/g) || []).length, 2);
  assertMatch(text, /vod-\[\^\\\/\]\+\\\.crunchyrollcdn\\\.com/);
  assertMatch(text, /Scripts\/Crunchyroll\.tvOS\.Subtitle\.response\.js/);
  assertEquals(/m3u8|m4s|mp4|\.ts|aac/.test(text), false);
});
```

- [ ] **Step 2: Run the contract test and observe failure**

Run:

```bash
deno test --allow-read Tests/Crunchyroll.tvOS.Subtitle.response.test.js
```

Expected: FAIL because `DualSubs.Crunchyroll.tvOS-Candidate.srmodule` does not exist.

- [ ] **Step 3: Create the candidate module**

Use this complete module structure:

```text
#!name=🍿️ DualSubs: Crunchyroll tvOS Candidate
#!desc=Crunchyroll tvOS ASS/WebVTT dual subtitles candidate
#!author=bluebearxv
#!homepage=https://github.com/bluebearxv/DualSubs.Crunchyroll

[Script]
Crunchyroll tvOS ASS SSA Candidate = type=http-response, pattern=^https:\/\/vod-[^\/]+\.crunchyrollcdn\.com\/.*\.(?:[aA][sS][sS]|[sS][sS][aA])(?:\?.*)?$, requires-body=1, max-size=0, timeout=60, script-path=https://cdn.jsdelivr.net/gh/bluebearxv/DualSubs.Crunchyroll@main/Scripts/Crunchyroll.tvOS.Subtitle.response.js
Crunchyroll tvOS WebVTT Candidate = type=http-response, pattern=^https:\/\/vod-[^\/]+\.crunchyrollcdn\.com\/.*\.(?:[vV][tT][tT]|[wW][eE][bB][vV][tT][tT])(?:\?.*)?$, requires-body=1, max-size=0, timeout=60, script-path=https://cdn.jsdelivr.net/gh/bluebearxv/DualSubs.Crunchyroll@main/Scripts/Crunchyroll.tvOS.Subtitle.response.js

[MITM]
hostname = %APPEND% *.crunchyrollcdn.com
```

- [ ] **Step 4: Run the contract test**

Run the same Deno test. Expected: PASS with `1 passed`.

- [ ] **Step 5: Commit the module contract**

```bash
git add DualSubs.Crunchyroll.tvOS-Candidate.srmodule Tests/Crunchyroll.tvOS.Subtitle.response.test.js
git commit -m "feat: add isolated tvOS candidate module"
```

### Task 3: Build the Shadowrocket Harness, Format Guard, and Language Detection

**Files:**
- Create: `Scripts/Crunchyroll.tvOS.Subtitle.response.js`
- Modify: `Tests/Crunchyroll.tvOS.Subtitle.response.test.js`

- [ ] **Step 1: Add a candidate runtime harness**

The test harness must pass URL, headers, body, HTTP mocks, and persistent-store state:

```javascript
async function runCandidate({
  url,
  body,
  headers = {},
  dictionary = {},
  httpError = false,
  stored = {},
}) {
  const source = await Deno.readTextFile("Scripts/Crunchyroll.tvOS.Subtitle.response.js");
  const requests = [];
  const writes = [];
  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("candidate did not call $done")), 1500);
    const httpClient = {
      get(request, callback) {
        const requestURL = typeof request === "string" ? request : request.url;
        requests.push(request);
        if (httpError) return queueMicrotask(() => callback(new Error("network failed"), null, null));
        const payload = new URL(requestURL).searchParams.get("q");
        const translated = payload.replace(/__CRT_(\d+)_BEGIN__\n([\s\S]*?)\n__CRT_\1_END__/g,
          (_all, index, text) => `__CRT_${index}_BEGIN__\n${dictionary[text]}\n__CRT_${index}_END__`);
        queueMicrotask(() => callback(null, { status: 200 }, JSON.stringify([[[translated]]])));
      },
    };
    const persistentStore = {
      read(key) { return Object.prototype.hasOwnProperty.call(stored, key) ? stored[key] : null; },
      write(value, key) { stored[key] = value; writes.push({ key, value }); return true; },
    };
    const done = (result) => { clearTimeout(timer); resolve({ result, requests, writes, stored }); };
    try {
      new Function("$request", "$response", "$httpClient", "$persistentStore", "$done", source)(
        { url }, { body, headers }, httpClient, persistentStore, done,
      );
    } catch (error) {
      clearTimeout(timer);
      reject(error);
    }
  });
}
```

- [ ] **Step 2: Add failing tests for binary fail-open and source-language mapping**

Add tests that assert:

```javascript
const binary = await runCandidate({
  url: "https://vod-test.crunchyrollcdn.com/file.ass",
  body: "\u0000\u0001\u0002binary",
});
assertEquals(Object.keys(binary.result).length, 0);
assertEquals(binary.requests.length, 0);

for (const [tag, expected] of [["en-US", "en"], ["ja-JP", "ja"], ["es-419", "es"], ["unknown", "auto"]]) {
  const result = await runCandidate({
    url: `https://vod-test.crunchyrollcdn.com/captions/show-${tag}.ass`,
    body: minimalAss("Hello world"),
    dictionary: { "Hello world": "你好世界" },
  });
  assertEquals(new URL(result.requests[0].url).searchParams.get("sl"), expected);
}
```

- [ ] **Step 3: Run the new tests and observe failure**

Expected: FAIL because the candidate script is absent.

- [ ] **Step 4: Create the fail-open runtime skeleton**

The script must define and use these concrete constants and entry guards:

```javascript
(function () {
  "use strict";
  var GOOGLE_ENDPOINT = "https://translate.googleapis.com/translate_a/single";
  var CACHE_KEY = "DualSubs.Crunchyroll.tvOS.cache.v1";
  var PROCESSED_KEY = "DualSubs.Crunchyroll.tvOS.processed.v1";
  var TARGET_LANGUAGE = "zh-CN";
  var MAX_ITEMS = 40;
  var MAX_URL_LENGTH = 5000;
  var body = $response && typeof $response.body === "string" ? $response.body : "";
  var url = $request && typeof $request.url === "string" ? $request.url : "";

  function finishOriginal() { $done({}); }
  function looksBinary(text) {
    var controls = 0;
    var sample = text.slice(0, 4096);
    var index;
    if (sample.indexOf("\u0000") !== -1) return true;
    for (index = 0; index < sample.length; index += 1) {
      if (sample.charCodeAt(index) < 9 || (sample.charCodeAt(index) > 13 && sample.charCodeAt(index) < 32)) controls += 1;
    }
    return sample.length > 0 && controls / sample.length > 0.02;
  }

  try {
    if (!body || looksBinary(body)) return finishOriginal();
    run();
  } catch (_error) {
    finishOriginal();
  }
}());
```

Implement `detectFormat(url, headers, body)` with suffix, Content-Type, then body-signature precedence. Implement `detectSourceLanguage(url)` using boundary-aware regular expressions ordered from specific regional tags to short tags. Unknown URLs must send the literal Google parameter `sl=auto`.

- [ ] **Step 5: Run format/language tests**

Expected: binary response returns `{}`, and all language cases pass.

- [ ] **Step 6: Commit runtime guards**

```bash
git add Scripts/Crunchyroll.tvOS.Subtitle.response.js Tests/Crunchyroll.tvOS.Subtitle.response.test.js
git commit -m "feat: detect tvOS subtitle formats and languages"
```

### Task 4: Implement Language-Aware Batching and Candidate Cache

**Files:**
- Modify: `Scripts/Crunchyroll.tvOS.Subtitle.response.js`
- Modify: `Tests/Crunchyroll.tvOS.Subtitle.response.test.js`

- [ ] **Step 1: Add failing batch and cache tests**

Tests must verify:

```javascript
assertEquals(result.requests.every((request) => request.url.length <= 5000), true);
assertEquals(result.requests.every((request) => new URL(request.url).searchParams.get("tl") === "zh-CN"), true);
assertEquals(result.requests.length < eligibleTextCount, true);
assertEquals(maxTextsInAnyRequest <= 40, true);
```

Run the same English text once with `sl=en` and once with `sl=ja`; assert the second execution makes a new request rather than reusing the English cache entry. Add damaged, duplicate, and crossed marker responses and assert affected records remain unchanged.

- [ ] **Step 2: Run tests and observe batch/cache failures**

Expected: FAIL because cache tuples, 40-item bound, and independent batch recovery are not implemented.

- [ ] **Step 3: Implement exact batch contracts**

Use markers:

```text
__CRT_0_BEGIN__
visible text
__CRT_0_END__
```

Implement these functions with consistent signatures:

```javascript
function cacheTuple(sl, tl, text) { return sl + "\u001f" + tl + "\u001f" + text; }
function makePayload(items) {
  var parts = [];
  var index;
  for (index = 0; index < items.length; index += 1) {
    parts.push("__CRT_" + index + "_BEGIN__\n" + items[index] + "\n__CRT_" + index + "_END__");
  }
  return parts.join("\n");
}
function makeGoogleURL(sl, items) {
  return GOOGLE_ENDPOINT + "?client=gtx&sl=" + encodeURIComponent(sl) +
    "&tl=" + encodeURIComponent(TARGET_LANGUAGE) + "&dt=t&q=" +
    encodeURIComponent(makePayload(items));
}
function makeBatches(sl, items) {
  var batches = [];
  var current = [];
  var index;
  for (index = 0; index < items.length; index += 1) {
    if (makeGoogleURL(sl, [items[index]]).length > MAX_URL_LENGTH) continue;
    if (current.length >= MAX_ITEMS ||
        (current.length && makeGoogleURL(sl, current.concat([items[index]])).length > MAX_URL_LENGTH)) {
      batches.push(current);
      current = [];
    }
    current.push(items[index]);
  }
  if (current.length) batches.push(current);
  return batches;
}
function parseGoogleBody(data) {
  var parsed = JSON.parse(data);
  var segments = parsed && parsed[0];
  var output = "";
  var index;
  if (!Array.isArray(segments)) throw new Error("Unexpected Google response");
  for (index = 0; index < segments.length; index += 1) {
    if (segments[index] && typeof segments[index][0] === "string") output += segments[index][0];
  }
  return output;
}
function parseBatchResult(output, items) {
  var result = Object.create(null);
  var previousEnd = -1;
  var index;
  for (index = 0; index < items.length; index += 1) {
    var begin = "__CRT_" + index + "_BEGIN__";
    var end = "__CRT_" + index + "_END__";
    var beginAt = output.indexOf(begin);
    var endAt = output.indexOf(end);
    if (output.split(begin).length !== 2 || output.split(end).length !== 2 ||
        beginAt <= previousEnd || endAt <= beginAt) return null;
    result[items[index]] = output.slice(beginAt + begin.length, endAt).trim();
    if (!result[items[index]]) return null;
    previousEnd = endAt + end.length;
  }
  if ((output.match(/__CRT_\d+_(?:BEGIN|END)__/g) || []).length !== items.length * 2) return null;
  return result;
}
function translateBatch(sl, items, callback) {
  $httpClient.get({ url: makeGoogleURL(sl, items), timeout: 30 }, function (error, response, data) {
    var status = response && (response.status || response.statusCode);
    if (error || (status && status !== 200) || typeof data !== "string") return callback(null);
    try { callback(parseBatchResult(parseGoogleBody(data), items)); }
    catch (_error) { callback(null); }
  });
}
function loadCache() {
  var empty = { version: 1, sequence: 0, entries: [] };
  var stored;
  var parsed;
  if (typeof $persistentStore === "undefined" || !$persistentStore.read) return empty;
  try {
    stored = $persistentStore.read(CACHE_KEY);
    if (!stored) return empty;
    parsed = JSON.parse(stored);
    return parsed.version === 1 && Array.isArray(parsed.entries) ? parsed : empty;
  } catch (_error) { return empty; }
}
function saveCache(cache) {
  if (typeof $persistentStore === "undefined" || !$persistentStore.write) return;
  cache.entries.sort(function (left, right) { return left.used - right.used; });
  if (cache.entries.length > 500) cache.entries = cache.entries.slice(cache.entries.length - 500);
  try { $persistentStore.write(JSON.stringify(cache), CACHE_KEY); }
  catch (_error) { return; }
}
```

Oversized individual strings are excluded from requests and remain original. A failed batch returns `null` and processing continues with the next batch.

- [ ] **Step 4: Run batch/cache tests**

Expected: PASS for URL size, item count, marker rejection, sequential continuation, and language-aware cache isolation.

### Task 5: Implement Format-Driven ASS/SSA Processing

**Files:**
- Create: `Tests/fixtures/crunchyroll-tvos-sample.ass`
- Modify: `Scripts/Crunchyroll.tvOS.Subtitle.response.js`
- Modify: `Tests/Crunchyroll.tvOS.Subtitle.response.test.js`

- [ ] **Step 1: Add the ASS fixture**

The fixture contains `[Script Info]`, `[V4+ Styles]`, `[Events]`, a standard Format line, dialogue with commas, original `\N`, `{{\i1}}` tags, a vector drawing, every skipped style, and ordinary styles.

- [ ] **Step 2: Add failing ASS assertions**

Assert exact preservation and output examples:

```javascript
assertMatch(output, /Hello, brave world\\N你好，勇敢的世界/);
assertMatch(output, /\{\\i1\}First line\\NSecond line\{\\i0\}\\N第一行 第二行/);
assertEquals(output.includes("Signs text\\N"), false);
assertEquals(output.includes("Karaoke text\\N"), false);
assertMatch(output, /Main - Italics[^\n]*Ordinary dialogue\\N普通对话/);
```

Add a custom Format order test with `Style` and `Text` indexes discovered from the active Format line. Add a non-lossless Format with fields after Text and embedded commas; assert that Dialogue is untouched.

- [ ] **Step 3: Run ASS tests and observe failure**

Expected: FAIL because ASS records are not yet parsed or rebuilt.

- [ ] **Step 4: Implement ASS parsing**

Use these data contracts:

```javascript
function parseAssFormat(line) {
  return { count: 10, styleIndex: 3, textIndex: 9, textIsLast: true };
}

function parseAssDialogue(line, format) {
  return {
    prefix: "Dialogue: ",
    fieldsBeforeText: [],
    originalText: "",
    rebuild: function (translation) { return this.prefix + this.fieldsBeforeText.join(",") + "," + this.originalText + "\\N" + translation; },
  };
}
```

The implementation derives indexes from the actual Format names, falls back to the standard layout only when Format is missing, and leaves ambiguous records unchanged. `visibleAssText` strips override tags and drawing spans only from translation input while preserving the original line.

Skip styles using this exact case-insensitive set:

```javascript
{ signs: true, sign: true, op: true, ed: true, song: true, karaoke: true }
```

- [ ] **Step 5: Run ASS and stable tests**

Run:

```bash
deno test --allow-read Tests/Crunchyroll.tvOS.Subtitle.response.test.js
deno test --allow-read Tests/Crunchyroll.Subtitle.response.test.js
```

Expected: candidate ASS tests pass and all 12 stable tests pass.

- [ ] **Step 6: Commit ASS support**

```bash
git add Scripts/Crunchyroll.tvOS.Subtitle.response.js Tests/Crunchyroll.tvOS.Subtitle.response.test.js Tests/fixtures/crunchyroll-tvos-sample.ass
git commit -m "feat: translate tvOS ASS and SSA subtitles"
```

### Task 6: Implement WebVTT Cue Processing

**Files:**
- Create: `Tests/fixtures/crunchyroll-tvos-sample.vtt`
- Modify: `Scripts/Crunchyroll.tvOS.Subtitle.response.js`
- Modify: `Tests/Crunchyroll.tvOS.Subtitle.response.test.js`

- [ ] **Step 1: Add a comprehensive VTT fixture**

Use a fixture with this structure:

```vtt
WEBVTT - Crunchyroll sample

STYLE
::cue(.speaker) { color: lime; }

REGION
id:main
width:80%

NOTE keep this comment unchanged

cue-1
00:00:01.000 --> 00:00:04.000 line:90% align:center
<v Narrator>Hello world</v>

00:00:05.000 --> 00:00:09.000 position:20%
First line
<i>Second line</i>
```

- [ ] **Step 2: Add failing VTT tests**

Assert:

```javascript
assertMatch(output, /<v Narrator>Hello world<\/v>\n你好世界/);
assertMatch(output, /First line\n<i>Second line<\/i>\n第一行 第二行/);
assertMatch(output, /cue-1\n00:00:01\.000 --> 00:00:04\.000 line:90% align:center/);
assertMatch(output, /NOTE keep this comment unchanged/);
assertMatch(output, /STYLE\n::cue\(\.speaker\)/);
assertMatch(output, /REGION\nid:main\nwidth:80%/);
```

- [ ] **Step 3: Run VTT tests and observe failure**

Expected: FAIL because cue blocks are not yet translated.

- [ ] **Step 4: Implement the VTT block state machine**

Implement:

```javascript
function isVttTiming(line) {
  return /^\s*\d{2,}:\d{2}(?::\d{2})?\.\d{3}\s+-->\s+\d{2,}:\d{2}(?::\d{2})?\.\d{3}(?:\s+.*)?$/.test(line);
}

function cleanVttText(lines) {
  return lines.join(" ").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}
```

Split the document into blank-line-delimited blocks while retaining exact line endings. Classify `NOTE`, `STYLE`, and `REGION` before cue detection. For cue blocks, find the timing line, preserve all existing lines, and append one translated line only after the final payload line.

- [ ] **Step 5: Run all VTT, ASS, and stable tests**

Expected: all tests pass with no changes to stable artifacts.

- [ ] **Step 6: Commit WebVTT support**

```bash
git add Scripts/Crunchyroll.tvOS.Subtitle.response.js Tests/Crunchyroll.tvOS.Subtitle.response.test.js Tests/fixtures/crunchyroll-tvos-sample.vtt
git commit -m "feat: translate tvOS WebVTT subtitles"
```

### Task 7: Add Duplicate Guard, Header Repair, and Complete Fail-Open Coverage

**Files:**
- Modify: `Scripts/Crunchyroll.tvOS.Subtitle.response.js`
- Modify: `Tests/Crunchyroll.tvOS.Subtitle.response.test.js`

- [ ] **Step 1: Add failing duplicate and header tests**

Process a subtitle, then pass the modified body back with the same persistent-store object. Assert the second result is `{}` and makes zero Google requests.

For a successful modification, start with:

```javascript
{
  "Content-Type": "text/vtt; charset=utf-8",
  "Content-Length": "1234",
  "content-encoding": "gzip",
  "Cache-Control": "public",
}
```

Assert the result headers preserve Content-Type and Cache-Control but contain no case variant of Content-Length or Content-Encoding. For Google failure, malformed JSON, unknown text, and binary input, assert the result is exactly `{}`.

- [ ] **Step 2: Run tests and observe failure**

Expected: FAIL because processed fingerprints and header cloning are incomplete.

- [ ] **Step 3: Implement processed fingerprints and header repair**

Use deterministic 32-bit FNV-1a-style hashing:

```javascript
function fingerprint(text) {
  var hash = 2166136261;
  var index;
  for (index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul ? Math.imul(hash, 16777619) : ((hash * 16777619) >>> 0);
  }
  return (hash >>> 0).toString(16) + ":" + text.length;
}
```

Store only fingerprints of successfully modified output bodies under `PROCESSED_KEY`, with version 1 and at most 100 entries. Check the current body fingerprint before parsing.

Header repair uses:

```javascript
function repairedHeaders(headers) {
  var output = {};
  var key;
  for (key in headers) {
    if (!Object.prototype.hasOwnProperty.call(headers, key)) continue;
    if (/^content-(?:length|encoding)$/i.test(key)) continue;
    output[key] = headers[key];
  }
  return output;
}
```

Only successful body changes call `$done({ body: outputBody, headers: repairedHeaders($response.headers || {}) })`. Every unmodified path calls `$done({})`.

- [ ] **Step 4: Run the complete offline suite and syntax checks**

```bash
deno task test
deno check Scripts/Crunchyroll.Subtitle.response.js
deno check Scripts/Crunchyroll.tvOS.Subtitle.response.js
```

Expected: 12 stable tests plus at least 24 candidate tests pass; both scripts check successfully.

- [ ] **Step 5: Commit fail-open hardening**

```bash
git add Scripts/Crunchyroll.tvOS.Subtitle.response.js Tests/Crunchyroll.tvOS.Subtitle.response.test.js
git commit -m "fix: harden tvOS candidate fail-open behavior"
```

### Task 8: Document Candidate Installation and True-Device Test

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Add the candidate README section**

Document:

```text
https://cdn.jsdelivr.net/gh/bluebearxv/DualSubs.Crunchyroll@main/DualSubs.Crunchyroll.tvOS-Candidate.srmodule
```

Include these exact operational points:

- Candidate is experimental and does not replace the stable iPhone module.
- Keep DualSubs Universal enabled if required.
- Temporarily disable stable DualSubs.Crunchyroll during candidate testing to prevent duplicate ASS processing.
- Enable HTTPS decryption and trust the relevant CA.
- Confirm MITM contains `*.crunchyrollcdn.com`.
- Force-quit Crunchyroll, reopen it, select English or Japanese subtitles, and play the same episode for at least 60 seconds.
- If Chinese appears, record ASS or VTT as the matched format.
- If no Chinese appears, report “tvOS did not hit a standalone ASS/VTT candidate rule”; the next phase is HLS subtitle playlist capture, not an automatic script-failure conclusion.
- The candidate does not process m3u8, MP4, M4S, TS, or AAC.

- [ ] **Step 2: Verify README URLs and stable wording**

Run:

```bash
rg -n "tvOS Candidate|DualSubs.Crunchyroll.tvOS-Candidate.srmodule|did not hit a standalone ASS/VTT|m3u8" README.md
```

Expected: all four candidate concepts are present.

- [ ] **Step 3: Commit documentation**

```bash
git add README.md
git commit -m "docs: add tvOS candidate test instructions"
```

### Task 9: Final Verification, Security Scan, Push, and CDN Validation

**Files:**
- Verify all tracked files

- [ ] **Step 1: Verify stable artifacts again**

```bash
test "$(git hash-object DualSubs.Crunchyroll.srmodule)" = "6f777944581b3285d5e1d2b769a7ddecbd06634f"
test "$(git hash-object Scripts/Crunchyroll.Subtitle.response.js)" = "e76c4b80cebefeb7c0e7df187c4680c8ba97a00d"
git diff bf16560 -- DualSubs.Crunchyroll.srmodule Scripts/Crunchyroll.Subtitle.response.js --exit-code
```

Expected: no output and exit 0.

- [ ] **Step 2: Run all automated verification**

```bash
deno task test
deno check Scripts/Crunchyroll.Subtitle.response.js
deno check Scripts/Crunchyroll.tvOS.Subtitle.response.js
deno task test:live
```

Expected: all offline tests pass, both scripts check, and live smoke reports two inputs with exact markers and Chinese output.

- [ ] **Step 3: Scan staged/tracked publication scope**

Run:

```bash
git status --short
git ls-files | rg '\.(pcap|pcapng|mitm|p12|pem|cer|mobileconfig|db|sqlite)$' && exit 1 || true
git grep -nEi 'authorization:[[:space:]]*bearer|set-cookie:|BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|password[[:space:]]*=' -- ':!docs/superpowers/**' && exit 1 || true
```

Expected: no private artifact or credential match. Only intentional source/docs changes are tracked.

- [ ] **Step 4: Push main**

```bash
git push origin main
```

Expected: `main -> main` succeeds.

- [ ] **Step 5: Verify GitHub Raw endpoints**

```bash
curl -fsSL https://raw.githubusercontent.com/bluebearxv/DualSubs.Crunchyroll/main/DualSubs.Crunchyroll.tvOS-Candidate.srmodule
curl -fsSL https://raw.githubusercontent.com/bluebearxv/DualSubs.Crunchyroll/main/Scripts/Crunchyroll.tvOS.Subtitle.response.js
```

Expected: module metadata and candidate script content are returned.

- [ ] **Step 6: Verify jsDelivr endpoint**

```bash
curl -fsSL "https://cdn.jsdelivr.net/gh/bluebearxv/DualSubs.Crunchyroll@main/DualSubs.Crunchyroll.tvOS-Candidate.srmodule"
```

Expected: the published candidate module is returned. If jsDelivr still serves a previous cache state, verify the immutable commit-SHA URL first and retry the `@main` URL after cache propagation.

- [ ] **Step 7: Record final handoff**

Report:

```text
Commit SHA
jsDelivr module URL
GitHub Raw module URL
GitHub Raw script URL
stable test count and candidate test count
live Google smoke result
stable-vs-candidate behavior differences
Apple TV true-device steps
explicit stable-module unchanged statement
```
