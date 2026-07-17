function assertMatch(actual, expected, message) {
  if (!expected.test(actual)) {
    throw new Error(
      message || `Expected ${JSON.stringify(actual)} to match ${expected}`,
    );
  }
}

function assertEquals(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(
      message ||
        `Expected ${JSON.stringify(actual)} to equal ${
          JSON.stringify(expected)
        }`,
    );
  }
}

function makeGoogleBody(source, dictionary) {
  const translated = source.replace(
    /(__CRDS_(\d+)_BEGIN__\n)([\s\S]*?)(\n__CRDS_\2_END__)/g,
    (_match, begin, _index, text, end) => {
      if (!(text in dictionary)) {
        throw new Error(`Missing mock translation for ${JSON.stringify(text)}`);
      }
      return `${begin}${dictionary[text]}${end}`;
    },
  );
  return JSON.stringify([[[translated, source, null, null, 3]], null, "en"]);
}

function googleBodyFromText(translated, source = "source") {
  return JSON.stringify([[[translated, source, null, null, 3]], null, "en"]);
}

async function runScript({
  body,
  dictionary = {},
  storedCache = null,
  httpError = false,
  rawResponseBody = null,
}) {
  const source = await Deno.readTextFile(
    "Scripts/Crunchyroll.Subtitle.response.js",
  );
  const requests = [];
  const writes = [];

  return await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Shadowrocket script did not call $done")),
      1000,
    );
    const httpClient = {
      get(request, callback) {
        const url = typeof request === "string" ? request : request.url;
        requests.push(url);
        if (httpError) {
          queueMicrotask(() =>
            callback(new Error("network failed"), null, null)
          );
          return;
        }
        const sourceText = new URL(url).searchParams.get("q");
        const responseBody = rawResponseBody === null
          ? makeGoogleBody(sourceText, dictionary)
          : rawResponseBody;
        queueMicrotask(() => callback(null, { status: 200 }, responseBody));
      },
    };
    const persistentStore = {
      read() {
        return storedCache;
      },
      write(value, key) {
        writes.push({ key, value });
        return true;
      },
    };
    const done = (result) => {
      clearTimeout(timer);
      resolve({ ...result, requests, writes });
    };

    try {
      const execute = new Function(
        "$response",
        "$httpClient",
        "$persistentStore",
        "$done",
        source,
      );
      execute({ body }, httpClient, persistentStore, done);
    } catch (error) {
      clearTimeout(timer);
      reject(error);
    }
  });
}

function assWithDialogues(texts) {
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...texts.map((text, index) =>
      `Dialogue: 0,0:00:${String(index).padStart(2, "0")}.00,0:00:${
        String(index + 1).padStart(2, "0")
      }.00,Default,,0,0,0,,${text}`
    ),
    "",
  ].join("\n");
}

Deno.test("Shadowrocket module declares the response script and MITM contract", async () => {
  const moduleText = await Deno.readTextFile("DualSubs.Crunchyroll.srmodule");

  assertMatch(moduleText, /^#!name=DualSubs\.Crunchyroll$/m);
  assertMatch(moduleText, /^#!desc=.+$/m);
  assertMatch(moduleText, /^\[Script\]$/m);
  assertMatch(moduleText, /vod-fy-mod\\\.crunchyrollcdn\\\.com/);
  assertMatch(moduleText, /subtitle-\.\*\\\.ass/);
  assertMatch(moduleText, /type=http-response/);
  assertMatch(moduleText, /requires-body=true/);
  assertMatch(moduleText, /max-size=-1/);
  assertMatch(
    moduleText,
    /script-path=https:\/\/cdn\.jsdelivr\.net\/gh\/bluebearxv\/DualSubs\.Crunchyroll@main\/Scripts\/Crunchyroll\.Subtitle\.response\.js/,
  );
  assertMatch(moduleText, /^\[MITM\]$/m);
  assertMatch(moduleText, /^hostname = %APPEND% \*\.crunchyrollcdn\.com$/m);
});

Deno.test("translates eligible Events dialogue while preserving ASS fields", async () => {
  const body = await Deno.readTextFile("Tests/fixtures/crunchyroll-sample.ass");
  const result = await runScript({
    body,
    dictionary: {
      "Demon Emperor Arago once emerged from another world":
        "恶魔皇帝阿拉戈曾经从另一个世界出现",
      "Hello, brave new world": "你好，勇敢的新世界",
      "First line\nSecond line": "第一行\n第二行",
    },
  });

  assertMatch(
    result.body,
    /Demon Emperor Arago once emerged from another world\\N恶魔皇帝阿拉戈曾经从另一个世界出现/,
  );
  assertMatch(result.body, /Hello, brave new world\\N你好，勇敢的新世界/);
  assertMatch(
    result.body,
    /\{\\i1\}First line\\NSecond line\{\\i0\}\\N第一行\\N第二行/,
  );
  assertMatch(result.body, /Signs,,0,0,0,,DO NOT TRANSLATE/);
  assertEquals(result.body.includes("DO NOT TRANSLATE\\N"), false);
  assertEquals(result.body.includes("{\\b1}{\\b0}\\N"), false);
  assertEquals(
    result.requests.length,
    1,
    "all eligible dialogue should share one batch request",
  );
});

Deno.test("preserves BOM, CRLF, sections, timing, and original formatting", async () => {
  const fixture = await Deno.readTextFile(
    "Tests/fixtures/crunchyroll-sample.ass",
  );
  const body = `\uFEFF${fixture.replaceAll("\n", "\r\n")}`;
  const result = await runScript({
    body,
    dictionary: {
      "Demon Emperor Arago once emerged from another world": "甲",
      "Hello, brave new world": "乙",
      "First line\nSecond line": "丙\n丁",
    },
  });

  assertEquals(result.body.charCodeAt(0), 0xfeff);
  assertEquals(
    /(^|[^\r])\n/.test(result.body),
    false,
    "must not introduce bare LF endings",
  );
  assertMatch(result.body, /\[V4\+ Styles\]\r\n/);
  assertMatch(result.body, /0:00:01\.00,0:00:04\.00,Default,,0,0,0,,/);
  assertMatch(
    result.body,
    /\{\\i1\}First line\\NSecond line\{\\i0\}\\N丙\\N丁/,
  );
});

Deno.test("deduplicates dialogue and reuses its persistent translation cache", async () => {
  const source = "Demon Emperor Arago once emerged from another world";
  const translated = "恶魔皇帝阿拉戈曾经从另一个世界出现";
  const body = assWithDialogues([source, source]);
  const first = await runScript({ body, dictionary: { [source]: translated } });

  assertEquals(first.requests.length, 1);
  assertEquals(
    (new URL(first.requests[0]).searchParams.get("q").match(/Demon Emperor/g) ||
      []).length,
    1,
  );
  assertEquals(
    first.writes.length,
    1,
    "successful translations must update persistent cache",
  );
  const saved = JSON.parse(first.writes[0].value);
  assertEquals(saved.version, 1);
  assertEquals(saved.entries.length, 1);
  assertEquals(saved.entries[0].source, source);
  assertEquals(saved.entries[0].translation, translated);

  const second = await runScript({ body, storedCache: first.writes[0].value });
  assertEquals(
    second.requests.length,
    0,
    "cache hit must avoid Google request",
  );
  assertMatch(second.body, new RegExp(`${source}\\\\N${translated}`, "g"));
});

Deno.test("splits oversized translation input into bounded multi-dialogue requests", async () => {
  const texts = [];
  const dictionary = {};
  for (let index = 0; index < 40; index += 1) {
    const text = `Dialogue number ${index} ${"long subtitle text ".repeat(12)}`
      .trim();
    texts.push(text);
    dictionary[text] = `字幕 ${index}`;
  }

  const result = await runScript({ body: assWithDialogues(texts), dictionary });

  assertEquals(
    result.requests.length > 1,
    true,
    "large subtitle must use multiple batches",
  );
  assertEquals(result.requests.every((url) => url.length <= 6000), true);
  assertEquals(
    result.requests.length < texts.length,
    true,
    "batching must not degrade to one request per line",
  );
});

Deno.test("bounds cache size and evicts the oldest entry", async () => {
  const entries = [];
  for (let index = 0; index < 500; index += 1) {
    entries.push({
      source: `old ${index}`,
      translation: `旧 ${index}`,
      used: index + 1,
    });
  }
  const source = "A newly translated subtitle";
  const result = await runScript({
    body: assWithDialogues([source]),
    dictionary: { [source]: "一条新字幕" },
    storedCache: JSON.stringify({ version: 1, sequence: 500, entries }),
  });
  const saved = JSON.parse(result.writes[0].value);

  assertEquals(saved.entries.length, 500);
  assertEquals(saved.entries.some((entry) => entry.source === "old 0"), false);
  assertEquals(saved.entries.some((entry) => entry.source === source), true);
});

Deno.test("returns original playable ASS when Google fails or loses batch markers", async () => {
  const body = assWithDialogues(["Hello world"]);
  const networkFailure = await runScript({ body, httpError: true });
  const invalidJson = await runScript({ body, rawResponseBody: "not-json" });
  const damagedMarkers = await runScript({
    body,
    rawResponseBody: JSON.stringify([
      [["你好世界", "Hello world", null, null, 3]],
      null,
      "en",
    ]),
  });

  assertEquals(networkFailure.body, body);
  assertEquals(invalidJson.body, body);
  assertEquals(damagedMarkers.body, body);
});

Deno.test("skips a single dialogue that cannot fit inside the safe Google URL", async () => {
  const body = assWithDialogues([`Long subtitle ${"word ".repeat(2000)}`]);
  const result = await runScript({ body, httpError: true });

  assertEquals(result.requests.length, 0);
  assertEquals(result.body, body);
});

Deno.test("preserves CR-only and mixed line endings per original line", async () => {
  const source = "Hello world";
  const body = [
    "[Script Info]\r",
    "ScriptType: v4.00+\n",
    "[Events]\r\n",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\r",
    `Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,${source}\n`,
  ].join("");
  const expected = body.replace(`${source}\n`, `${source}\\N你好世界\n`);
  const result = await runScript({
    body,
    dictionary: { [source]: "你好世界" },
  });

  assertEquals(result.body, expected);
});

Deno.test("rejects a Google batch containing duplicate boundary markers", async () => {
  const body = assWithDialogues(["Hello world"]);
  const polluted = [
    "__CRDS_0_BEGIN__",
    "你好世界",
    "__CRDS_0_END__",
    "__CRDS_0_BEGIN__",
    "污染内容",
    "__CRDS_0_END__",
  ].join("\n");
  const result = await runScript({
    body,
    rawResponseBody: googleBodyFromText(polluted),
  });

  assertEquals(result.body, body);
});

Deno.test("rejects crossed Google batch boundaries", async () => {
  const body = assWithDialogues(["Hello world", "Goodbye world"]);
  const crossed = [
    "__CRDS_0_BEGIN__",
    "你好世界",
    "__CRDS_1_BEGIN__",
    "再见世界",
    "__CRDS_0_END__",
    "__CRDS_1_END__",
  ].join("\n");
  const result = await runScript({
    body,
    rawResponseBody: googleBodyFromText(crossed),
  });

  assertEquals(result.body, body);
});

Deno.test("does not translate ASS vector drawing commands", async () => {
  const drawing = "{\\p1}m 0 0 l 100 100{\\p0}";
  const body = assWithDialogues([drawing]);
  const result = await runScript({ body, httpError: true });

  assertEquals(result.requests.length, 0);
  assertEquals(result.body, body);
});
