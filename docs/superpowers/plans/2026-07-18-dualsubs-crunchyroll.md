# DualSubs.Crunchyroll Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish a standalone Shadowrocket module that converts intercepted Crunchyroll English ASS subtitles into playable English-Chinese bilingual ASS subtitles.

**Architecture:** A single ES5-compatible Shadowrocket response script parses ASS events, batches unique visible dialogue through Google Translate, caches translations in `$persistentStore`, and reconstructs only eligible `Dialogue:` text. A Deno sandbox test harness supplies Shadowrocket API mocks without introducing Deno APIs into production code.

**Tech Stack:** Shadowrocket module syntax and JavaScript API, ES5 JavaScript, Deno built-in test runner, Google Translate GTX endpoint, Git, GitHub CLI, jsDelivr.

---

## File Map

- `DualSubs.Crunchyroll.srmodule`: module metadata, response matcher, script URL, and MITM hostname.
- `Scripts/Crunchyroll.Subtitle.response.js`: complete production runtime.
- `Tests/Crunchyroll.Subtitle.response.test.js`: sandbox harness and behavioral tests.
- `Tests/google-live-smoke.js`: reproducible live Google batch-contract check.
- `Tests/fixtures/crunchyroll-sample.ass`: representative captured-format ASS fixture with the required sentence.
- `deno.json`: dependency-free test command and project metadata.
- `README.md`: installation, privacy, behavior, failure modes, and validation instructions.
- `LICENSE`: MIT license.

### Task 1: Verify Runtime Contracts and Add Failing Module Tests

**Files:**
- Create: `deno.json`
- Create: `Tests/Crunchyroll.Subtitle.response.test.js`
- Test: `Tests/Crunchyroll.Subtitle.response.test.js`

- [ ] **Step 1: Verify current Shadowrocket module examples and Google response shape**

Search primary/runtime-relevant sources for the current response script rule fields and call the configured Google endpoint with two marked inputs. Record only conclusions needed by the module and parser; do not copy third-party code.

- [ ] **Step 2: Create the dependency-free test command**

```json
{
  "tasks": {
    "test": "deno test --allow-read Tests/"
  }
}
```

- [ ] **Step 3: Write a failing module contract test**

Add a Deno test that reads `DualSubs.Crunchyroll.srmodule` and asserts:

```js
assert.match(moduleText, /^#!name=DualSubs\.Crunchyroll$/m);
assert.match(moduleText, /^\[Script\]$/m);
assert.match(moduleText, /vod-fy-mod\\\.crunchyrollcdn\\\.com/);
assert.match(moduleText, /subtitle-\.\*\\\.ass/);
assert.match(moduleText, /type=http-response/);
assert.match(moduleText, /requires-body=true/);
assert.match(moduleText, /Scripts\/Crunchyroll\.Subtitle\.response\.js/);
assert.match(moduleText, /^\[MITM\]$/m);
assert.match(moduleText, /^hostname = %APPEND% \*\.crunchyrollcdn\.com$/m);
```

- [ ] **Step 4: Run the test and verify RED**

Run: `deno task test`

Expected: FAIL because `DualSubs.Crunchyroll.srmodule` does not exist.

- [ ] **Step 5: Commit the red test**

```bash
git add deno.json Tests/Crunchyroll.Subtitle.response.test.js
git commit -m "test: define Shadowrocket module contract"
```

### Task 2: Implement and Verify the Shadowrocket Module

**Files:**
- Create: `DualSubs.Crunchyroll.srmodule`
- Modify: `Tests/Crunchyroll.Subtitle.response.test.js`

- [ ] **Step 1: Create the module using the verified syntax**

The module must contain this logical configuration, adjusted only if Step 1 verification proves a syntax field is different:

```ini
#!name=DualSubs.Crunchyroll
#!desc=Crunchyroll English ASS subtitles to English-Chinese bilingual subtitles
#!author=bluebearxv

[Script]
Crunchyroll Bilingual ASS = type=http-response, pattern=^https:\/\/vod-fy-mod\.crunchyrollcdn\.com\/.*subtitle-.*\.ass(?:\?.*)?$, requires-body=true, max-size=0, script-path=https://cdn.jsdelivr.net/gh/bluebearxv/DualSubs.Crunchyroll@main/Scripts/Crunchyroll.Subtitle.response.js

[MITM]
hostname = %APPEND% *.crunchyrollcdn.com
```

- [ ] **Step 2: Run the module contract test**

Run: `deno task test`

Expected: PASS for the module contract; runtime tests are not present yet.

- [ ] **Step 3: Commit**

```bash
git add DualSubs.Crunchyroll.srmodule Tests/Crunchyroll.Subtitle.response.test.js
git commit -m "feat: add Crunchyroll Shadowrocket module"
```

### Task 3: Add Failing ASS Parser and Preservation Tests

**Files:**
- Create: `Tests/fixtures/crunchyroll-sample.ass`
- Modify: `Tests/Crunchyroll.Subtitle.response.test.js`
- Test: `Tests/Crunchyroll.Subtitle.response.test.js`

- [ ] **Step 1: Add the representative fixture**

The fixture must include `[Script Info]`, `[V4+ Styles]`, `[Events]`, a standard `Format:` line, the required sentence, comma-containing dialogue, `Signs`, empty/tag-only text, and formatting escapes:

```ass
[Script Info]
ScriptType: v4.00+

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,48,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,0,2,60,60,35,1
Style: Signs,Arial,42,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,0,8,60,60,35,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:04.00,Default,,0,0,0,,Demon Emperor Arago once emerged from another world
Dialogue: 0,0:00:04.00,0:00:07.00,Default,,0,0,0,,Hello, brave new world
Dialogue: 0,0:00:07.00,0:00:10.00,Default,,0,0,0,,{\i1}First line\NSecond line{\i0}
Dialogue: 0,0:00:10.00,0:00:12.00,Signs,,0,0,0,,DO NOT TRANSLATE
```

- [ ] **Step 2: Add a VM harness**

Implement `runScript({ body, translations, storedCache, httpError })` in the test file. It must load the production source into a generated `AsyncFunction`, inject only the Shadowrocket mocks, capture every requested URL, emulate `get/read/write`, and resolve when `$done` is called.

- [ ] **Step 3: Add failing parser tests**

Assert that:

```js
assert.match(result.body, /Demon Emperor Arago once emerged from another world\\N恶魔皇帝阿拉戈曾经从另一个世界出现/);
assert.match(result.body, /Hello, brave new world\\N你好，勇敢的新世界/);
assert.match(result.body, /\{\\i1\}First line\\NSecond line\{\\i0\}\\N第一行\\N第二行/);
assert.match(result.body, /Signs,,0,0,0,,DO NOT TRANSLATE/);
assert.equal(result.body.includes("DO NOT TRANSLATE\\N"), false);
```

Also assert that metadata before `[Events]`, timestamps, nine event metadata fields, original tags, commas, BOM, and CRLF are unchanged.

- [ ] **Step 4: Run the tests and verify RED**

Run: `deno task test`

Expected: FAIL because `Scripts/Crunchyroll.Subtitle.response.js` does not exist.

- [ ] **Step 5: Commit the red tests**

```bash
git add Tests
git commit -m "test: cover ASS parsing and formatting preservation"
```

### Task 4: Implement ASS Parsing, Batching, Cache, and Fallback

**Files:**
- Create: `Scripts/Crunchyroll.Subtitle.response.js`
- Modify: `Tests/Crunchyroll.Subtitle.response.test.js`
- Test: `Tests/Crunchyroll.Subtitle.response.test.js`

- [ ] **Step 1: Implement minimal parser utilities**

The production script must define focused ES5 functions equivalent to:

```js
function parseDialogue(line) {
  var prefixMatch = line.match(/^(Dialogue:\s*)(.*)$/);
  if (!prefixMatch) return null;
  var fields = prefixMatch[2].split(",");
  if (fields.length < 10) return null;
  return {
    prefix: prefixMatch[1],
    metadata: fields.slice(0, 9),
    text: fields.slice(9).join(",")
  };
}
```

Add section tracking, visible-text extraction, ASS override removal, protected `\N` handling, and exact line-ending/BOM restoration.

- [ ] **Step 2: Implement deduplicated batching**

Collect unique normalized visible texts, insert deterministic `CRUNCHYROLLDS` index markers, and split batches before the encoded Google URL exceeds the configured safe length. Use only:

```text
client=gtx&sl=en&tl=zh-CN&dt=t&q=<encoded batch>
```

Reject any batch response that does not yield exactly one translation per original marker. Do not retry as one request per dialogue.

- [ ] **Step 3: Implement versioned bounded cache**

Read and write one `$persistentStore` JSON value containing `{ version: 1, entries: [...] }`. Store normalized source, translated text, and last-used sequence. Keep at most the configured maximum entries and tolerate unavailable or invalid storage.

- [ ] **Step 4: Add failure and cache tests**

Assert one request serves multiple unique dialogues, repeated source text is requested once, a second run uses zero requests, cache eviction is bounded, and HTTP errors/malformed JSON/damaged markers return the original affected lines.

- [ ] **Step 5: Run all tests and verify GREEN**

Run: `deno task test`

Expected: all module, parsing, batching, cache, and fallback tests PASS.

- [ ] **Step 6: Commit**

```bash
git add Scripts/Crunchyroll.Subtitle.response.js Tests/Crunchyroll.Subtitle.response.test.js
git commit -m "feat: translate Crunchyroll ASS subtitles"
```

### Task 5: Document, License, and Perform Live Verification

**Files:**
- Create: `README.md`
- Create: `LICENSE`
- Modify: `Tests/Crunchyroll.Subtitle.response.test.js`

- [ ] **Step 1: Add the MIT license**

Use the standard MIT license text with copyright `2026 bluebearxv`.

- [ ] **Step 2: Write README**

Document the jsDelivr URL, Shadowrocket path `配置 → 模块 → + → URL 导入`, MITM certificate requirement, supported host/path, Google subtitle disclosure, batching/cache behavior, fail-open behavior, test commands, fixture provenance limitation, troubleshooting, and uninstall steps.

- [ ] **Step 3: Run deterministic verification**

Run:

```bash
deno task test
git diff --check
deno check Scripts/Crunchyroll.Subtitle.response.js
```

Expected: all tests PASS, no whitespace errors, and syntax check exits zero.

- [ ] **Step 4: Run the live Google smoke test**

Call the endpoint with two marked English inputs and verify HTTP 200, valid JSON, preserved batch boundaries, and non-empty Simplified Chinese output. Do not assert exact live wording.

- [ ] **Step 5: Scan publish scope**

Run tracked-file and sensitive-pattern checks. Confirm there are no environment files, credentials, cookies, private keys, databases, media, caches, or unrelated artifacts.

- [ ] **Step 6: Commit**

```bash
git add README.md LICENSE deno.json
git commit -m "docs: add installation and privacy guidance"
```

### Task 6: Publish and Validate GitHub/jsDelivr Delivery

**Files:**
- No source changes expected.

- [ ] **Step 1: Confirm GitHub authentication**

Run: `gh auth status`

Expected: account `bluebearxv` is logged in. If the current invalid token remains, run `gh auth login -h github.com --web` and let Joe complete the browser/device authorization.

- [ ] **Step 2: Create the one approved public repository and push**

```bash
gh repo create bluebearxv/DualSubs.Crunchyroll --public --source=. --remote=origin --push
```

- [ ] **Step 3: Verify repository state**

Run:

```bash
git status --short --branch
gh repo view bluebearxv/DualSubs.Crunchyroll --json nameWithOwner,visibility,url,defaultBranchRef
```

Expected: clean `main`, visibility `PUBLIC`, and no visibility changes to any other repository.

- [ ] **Step 4: Verify published assets**

Fetch the GitHub raw script/module and jsDelivr module URL. Confirm HTTP 200, module metadata, MITM hostname, matcher, and script URL. Retry jsDelivr after normal CDN propagation delay if GitHub is already correct.

- [ ] **Step 5: Report handoff**

Return the GitHub URL, jsDelivr Raw URL, Shadowrocket import steps, verified test results, live Google result, and any limitation regarding the unavailable full captured ASS object.
