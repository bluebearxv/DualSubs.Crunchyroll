function assertMatch(actual, expected, message) {
  if (!expected.test(actual)) {
    throw new Error(
      message || `${JSON.stringify(actual)} did not match ${expected}`,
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

function minimalAss(text, style = "Default") {
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    `Dialogue: 0,0:00:01.00,0:00:03.00,${style},,0,0,0,,${text}`,
    "",
  ].join("\n");
}

function translatedGoogleBody(payload, dictionary) {
  const translated = payload.replace(
    /__CRT_(\d+)_BEGIN__\n([\s\S]*?)\n__CRT_\1_END__/g,
    (_all, index, text) => {
      if (!(text in dictionary)) {
        throw new Error(`Missing mock translation for ${JSON.stringify(text)}`);
      }
      return `__CRT_${index}_BEGIN__\n${
        dictionary[text]
      }\n__CRT_${index}_END__`;
    },
  );
  return JSON.stringify([[[translated, payload, null, null, 3]], null, "auto"]);
}

async function runCandidate({
  url,
  body,
  headers = {},
  dictionary = {},
  httpError = false,
  rawResponseBody = null,
  responsePlan = null,
  stored = {},
}) {
  const source = await Deno.readTextFile(
    "Scripts/Crunchyroll.tvOS.Subtitle.response.js",
  );
  const requests = [];
  const writes = [];

  return await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("candidate did not call $done")),
      2000,
    );
    const httpClient = {
      get(request, callback) {
        const requestURL = typeof request === "string" ? request : request.url;
        requests.push(request);
        const planned = responsePlan
          ? responsePlan(requests.length - 1, requestURL)
          : null;
        if (planned?.error) {
          queueMicrotask(() => callback(new Error(planned.error), null, null));
          return;
        }
        if (httpError) {
          queueMicrotask(() =>
            callback(new Error("network failed"), null, null)
          );
          return;
        }
        const payload = new URL(requestURL).searchParams.get("q");
        const responseBody = planned && typeof planned.body === "string"
          ? planned.body
          : rawResponseBody === null
          ? translatedGoogleBody(payload, dictionary)
          : rawResponseBody;
        queueMicrotask(() => callback(null, { status: 200 }, responseBody));
      },
    };
    const persistentStore = {
      read(key) {
        return Object.prototype.hasOwnProperty.call(stored, key)
          ? stored[key]
          : null;
      },
      write(value, key) {
        stored[key] = value;
        writes.push({ key, value });
        return true;
      },
    };
    const done = (result) => {
      clearTimeout(timer);
      resolve({ result, requests, writes, stored });
    };

    try {
      new Function(
        "$request",
        "$response",
        "$httpClient",
        "$persistentStore",
        "$done",
        source,
      )({ url }, { body, headers }, httpClient, persistentStore, done);
    } catch (error) {
      clearTimeout(timer);
      reject(error);
    }
  });
}

Deno.test("tvOS candidate module is isolated and matches only standalone subtitle files", async () => {
  const text = await Deno.readTextFile(
    "DualSubs.Crunchyroll.tvOS-Candidate.srmodule",
  );

  assertMatch(text, /^#!name=🍿️ DualSubs: Crunchyroll tvOS Candidate$/m);
  assertMatch(
    text,
    /^#!desc=Crunchyroll tvOS ASS\/WebVTT dual subtitles candidate$/m,
  );
  assertMatch(text, /^#!author=bluebearxv$/m);
  assertMatch(text, /^hostname = %APPEND% \*\.crunchyrollcdn\.com$/m);
  assertEquals((text.match(/type=http-response/g) || []).length, 2);
  assertEquals((text.match(/requires-body=1/g) || []).length, 2);
  assertEquals((text.match(/max-size=0/g) || []).length, 2);
  assertEquals((text.match(/timeout=60/g) || []).length, 2);
  assertEquals((text.match(/vod-\[\^\\\/\]\+/g) || []).length, 2);
  assertEquals(
    (text.match(/Scripts\/Crunchyroll\.tvOS\.Subtitle\.response\.js/g) || [])
      .length,
    2,
  );
  assertMatch(text, /\[aA\]\[sS\]\[sS\]/);
  assertMatch(text, /\[sS\]\[sS\]\[aA\]/);
  assertMatch(text, /\[vV\]\[tT\]\[tT\]/);
  assertMatch(text, /\[wW\]\[eE\]\[bB\]\[vV\]\[tT\]\[tT\]/);
  assertEquals(/m3u8|m4s|mp4|\.ts|aac/.test(text), false);
});

Deno.test("fails open for a binary body without calling Google", async () => {
  const run = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/file.ass",
    body: "\u0000\u0001\u0002binary",
  });

  assertEquals(Object.keys(run.result).length, 0);
  assertEquals(run.requests.length, 0);
});

Deno.test("detects source language from bounded URL tags and defaults to auto", async () => {
  const cases = [
    ["en-US", "en", "Hello world"],
    ["en-GB", "en", "Good evening"],
    ["ja-JP", "ja", "おはよう"],
    ["es-419", "es", "Hola mundo"],
    ["pt-BR", "pt", "Olá mundo"],
    ["fr-FR", "fr", "Bonjour"],
    ["de-DE", "de", "Guten Tag"],
    ["it-IT", "it", "Buongiorno"],
    ["unknown", "auto", "Mystery language"],
  ];

  for (const [tag, expected, text] of cases) {
    const run = await runCandidate({
      url:
        `https://vod-test.crunchyrollcdn.com/captions/show-${tag}.ass?token=redacted`,
      body: minimalAss(text),
      dictionary: { [text]: "中文" },
    });
    assertEquals(run.requests.length, 1);
    const request = run.requests[0];
    const requestURL = typeof request === "string" ? request : request.url;
    assertEquals(new URL(requestURL).searchParams.get("sl"), expected);
    assertEquals(new URL(requestURL).searchParams.get("tl"), "zh-CN");
  }
});

Deno.test("detects language from the filename before path and ignores query tags", async () => {
  const run = await runCandidate({
    url:
      "https://vod-test.crunchyrollcdn.com/library/en/show-ja.ass?redirect=en-US#fr-FR",
    body: minimalAss("Shared text"),
    dictionary: { "Shared text": "共享文本" },
  });
  assertEquals(new URL(run.requests[0].url).searchParams.get("sl"), "ja");

  const hostOnly = await runCandidate({
    url: "https://vod-en.crunchyrollcdn.com/library/show.ass",
    body: minimalAss("Shared text"),
    dictionary: { "Shared text": "共享文本" },
  });
  assertEquals(
    new URL(hostOnly.requests[0].url).searchParams.get("sl"),
    "auto",
  );
});

Deno.test("translates ASS text with commas while preserving tags and original line breaks", async () => {
  const body = await Deno.readTextFile(
    "Tests/fixtures/crunchyroll-tvos-sample.ass",
  );
  const run = await runCandidate({
    url:
      "https://vod-fy-mod.crunchyrollcdn.com/clean/captions-en-US.ASS?sig=redacted",
    body,
    dictionary: {
      "Hello, brave world": "你好，勇敢的世界",
      "First line Second line": "第一行 第二行",
      "Ordinary dialogue": "普通对话",
    },
  });

  assertMatch(run.result.body, /Hello, brave world\\N你好，勇敢的世界/);
  assertMatch(
    run.result.body,
    /\{\\i1\}First line\\NSecond line\{\\i0\}\\N第一行 第二行/,
  );
  assertMatch(run.result.body, /Ordinary dialogue\\N普通对话/);
  assertEquals(run.result.body.includes("Signs text\\N"), false);
  assertEquals(run.result.body.includes("Sign text\\N"), false);
  assertEquals(run.result.body.includes("Opening song\\N"), false);
  assertEquals(run.result.body.includes("Ending song\\N"), false);
  assertEquals(run.result.body.includes("Song text\\N"), false);
  assertEquals(run.result.body.includes("Karaoke text\\N"), false);
  assertEquals(run.result.body.includes("m 0 0 l 100 100\\N"), false);
});

Deno.test("uses the active ASS Format line and leaves ambiguous Text layouts unchanged", async () => {
  const supported = [
    "[Script Info]",
    "[Events]",
    "Format: Start, End, Style, Text",
    "Dialogue: 0:00:01.00,0:00:03.00,Default,Hello, comma world",
    "",
  ].join("\n");
  const translated = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/path/show-en.ass",
    body: supported,
    dictionary: { "Hello, comma world": "你好，逗号世界" },
  });
  assertMatch(
    translated.result.body,
    /Default,Hello, comma world\\N你好，逗号世界/,
  );

  const ambiguous = [
    "[Script Info]",
    "[Events]",
    "Format: Start, Text, Style",
    "Dialogue: 0:00:01.00,Hello, comma world,Default",
    "",
  ].join("\n");
  const untouched = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/path/show-en.ass",
    body: ambiguous,
    dictionary: {},
  });
  assertEquals(Object.keys(untouched.result).length, 0);
  assertEquals(untouched.requests.length, 0);
});

Deno.test("recognizes ASS and VTT by Content-Type or body signature", async () => {
  const ass = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/object",
    body: minimalAss("Hello world"),
    headers: { "Content-Type": "text/x-ass; charset=utf-8" },
    dictionary: { "Hello world": "你好世界" },
  });
  assertMatch(ass.result.body, /Hello world\\N你好世界/);

  const unknown = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/object.bin",
    body: "plain text without a subtitle signature",
  });
  assertEquals(Object.keys(unknown.result).length, 0);
  assertEquals(unknown.requests.length, 0);
});

Deno.test("batches at most 40 items and keeps every Google URL within 5000 characters", async () => {
  const dialogues = [];
  const dictionary = {};
  for (let index = 0; index < 45; index += 1) {
    const text = `Subtitle line ${index} ${"word ".repeat(8)}`.trim();
    dialogues.push(
      `Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,${text}`,
    );
    dictionary[text] = `字幕 ${index}`;
  }
  const body = [
    "[Script Info]",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...dialogues,
    "",
  ].join("\n");
  const run = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/path/show-en-US.ass",
    body,
    dictionary,
  });

  assertEquals(run.requests.length > 1, true);
  assertEquals(
    run.requests.every((request) => request.url.length <= 5000),
    true,
  );
  assertEquals(
    run.requests.every((request) => {
      const payload = new URL(request.url).searchParams.get("q");
      return (payload.match(/__CRT_\d+_BEGIN__/g) || []).length <= 40;
    }),
    true,
  );
  assertMatch(run.result.body, /Subtitle line 44[^\n]*\\N字幕 44/);
});

Deno.test("cache keys include source and target languages", async () => {
  const stored = {};
  const body = minimalAss("Shared text");
  const english = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/path/show-en-US.ass",
    body,
    dictionary: { "Shared text": "共享文本" },
    stored,
  });
  assertEquals(english.requests.length, 1);

  const englishAgain = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/path/show-en-US.ass",
    body,
    stored,
  });
  assertEquals(englishAgain.requests.length, 0);
  assertMatch(englishAgain.result.body, /Shared text\\N共享文本/);

  const japanese = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/path/show-ja-JP.ass",
    body,
    dictionary: { "Shared text": "共有テキスト" },
    stored,
  });
  assertEquals(japanese.requests.length, 1);
});

Deno.test("Google failure and damaged marker output preserve the original response", async () => {
  const body = minimalAss("Hello world");
  const network = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/show-en.ass",
    body,
    httpError: true,
  });
  const damaged = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/show-en.ass",
    body,
    rawResponseBody: JSON.stringify([[["你好世界"]]]),
  });
  assertEquals(Object.keys(network.result).length, 0);
  assertEquals(Object.keys(damaged.result).length, 0);
});

Deno.test("translates WebVTT cue payloads while preserving metadata blocks and settings", async () => {
  const body = await Deno.readTextFile(
    "Tests/fixtures/crunchyroll-tvos-sample.vtt",
  );
  const run = await runCandidate({
    url:
      "https://vod-fy-mod.crunchyrollcdn.com/captions/show-ja-JP.WebVTT?sig=redacted",
    body,
    dictionary: {
      "Hello world": "你好世界",
      "First line Second line": "第一行 第二行",
    },
  });

  assertMatch(run.result.body, /<v Narrator>Hello world<\/v>\n你好世界/);
  assertMatch(
    run.result.body,
    /First line\n<i>Second line<\/i>\n第一行 第二行/,
  );
  assertMatch(
    run.result.body,
    /cue-1\n00:00:01\.000 --> 00:00:04\.000 line:90% align:center/,
  );
  assertMatch(run.result.body, /NOTE keep this comment unchanged/);
  assertMatch(run.result.body, /STYLE\n::cue\(\.speaker\)/);
  assertMatch(run.result.body, /REGION\nid:main\nwidth:80%/);
});

Deno.test("processed fingerprints prevent duplicate output and repair stale headers", async () => {
  const stored = {};
  const first = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/show-en.vtt",
    body: "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHello world\n",
    headers: {
      "Content-Type": "text/vtt; charset=utf-8",
      "Content-Length": "1234",
      "content-encoding": "gzip",
      "Cache-Control": "public",
    },
    dictionary: { "Hello world": "你好世界" },
    stored,
  });
  assertEquals(first.result.headers["Content-Type"], "text/vtt; charset=utf-8");
  assertEquals(first.result.headers["Cache-Control"], "public");
  assertEquals("Content-Length" in first.result.headers, false);
  assertEquals("content-encoding" in first.result.headers, false);

  const second = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/show-en.vtt",
    body: first.result.body,
    headers: first.result.headers,
    stored,
  });
  assertEquals(Object.keys(second.result).length, 0);
  assertEquals(second.requests.length, 0);
});

Deno.test("matches SSA without a subtitle filename and permits a query string", async () => {
  const run = await runCandidate({
    url:
      "https://vod-random.crunchyrollcdn.com/clean/dialogue-en-US.SSA?expires=redacted",
    body: minimalAss("Hello world"),
    dictionary: { "Hello world": "你好世界" },
  });
  assertMatch(run.result.body, /Hello world\\N你好世界/);
});

Deno.test("falls back to the standard ten ASS fields when Format is missing", async () => {
  const body = [
    "[Script Info]",
    "[Events]",
    "Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,Fallback text",
    "",
  ].join("\n");
  const run = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/fallback-en.ass",
    body,
    dictionary: { "Fallback text": "后备文本" },
  });
  assertMatch(run.result.body, /Fallback text\\N后备文本/);
});

Deno.test("fails open when an explicit ASS Format omits the Text field", async () => {
  const body = [
    "[Script Info]",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect",
    "Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,Do not guess",
    "",
  ].join("\n");
  const run = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/malformed-en.ass",
    body,
    dictionary: { "Do not guess": "不要猜测" },
  });
  assertEquals(Object.keys(run.result).length, 0);
  assertEquals(run.requests.length, 0);
});

Deno.test("fails open when an ASS Format declares Text more than once", async () => {
  const body = [
    "[Script Info]",
    "[Events]",
    "Format: Start, Text, Style, Text",
    "Dialogue: 0:00:01.00,First,Default,Second",
    "",
  ].join("\n");
  const run = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/duplicate-en.ass",
    body,
    dictionary: { Second: "第二" },
  });
  assertEquals(Object.keys(run.result).length, 0);
  assertEquals(run.requests.length, 0);
});

Deno.test("preserves ASS BOM and CRLF line endings", async () => {
  const body = `\uFEFF${minimalAss("Hello world").replaceAll("\n", "\r\n")}`;
  const run = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/show-en.ass",
    body,
    dictionary: { "Hello world": "你好世界" },
  });
  assertEquals(run.result.body.charCodeAt(0), 0xfeff);
  assertEquals(/(^|[^\r])\n/.test(run.result.body), false);
});

Deno.test("does not send VTT tag-only cues or metadata blocks to Google", async () => {
  const body = [
    "WEBVTT",
    "",
    "NOTE 00:00:01.000 --> 00:00:02.000 is not a cue",
    "Metadata only",
    "",
    "00:00:03.000 --> 00:00:04.000",
    "<c.highlight></c>",
    "",
    "00:00:05.000 --> 00:00:06.000",
    "Hello world",
    "",
  ].join("\n");
  const run = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/show-en.vtt",
    body,
    dictionary: { "Hello world": "你好世界" },
  });
  assertEquals(run.requests.length, 1);
  const payload = new URL(run.requests[0].url).searchParams.get("q");
  assertEquals(payload.includes("Metadata only"), false);
  assertEquals(payload.includes("highlight"), false);
  assertMatch(run.result.body, /Hello world\n你好世界/);
});

Deno.test("uses a 30-second timeout and sends translation batches sequentially", async () => {
  const body = minimalAss("Hello world");
  const run = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/show-en.ass",
    body,
    dictionary: { "Hello world": "你好世界" },
  });
  assertEquals(run.requests.length, 1);
  assertEquals(run.requests[0].timeout, 30);
});

Deno.test("rejects duplicate and crossed Google batch markers", async () => {
  const body = [
    "[Script Info]",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    "Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,One",
    "Dialogue: 0,0:00:02.00,0:00:03.00,Default,,0,0,0,,Two",
    "",
  ].join("\n");
  const duplicate = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/show-en.ass",
    body,
    rawResponseBody: JSON.stringify([[[
      "__CRT_0_BEGIN__\n一\n__CRT_0_END__\n__CRT_0_BEGIN__\n污染\n__CRT_0_END__",
    ]]]),
  });
  const crossed = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/show-en.ass",
    body,
    rawResponseBody: JSON.stringify([[[
      "__CRT_0_BEGIN__\n一\n__CRT_1_BEGIN__\n二\n__CRT_0_END__\n__CRT_1_END__",
    ]]]),
  });
  assertEquals(Object.keys(duplicate.result).length, 0);
  assertEquals(Object.keys(crossed.result).length, 0);
});

Deno.test("keeps only a failed batch original while retaining successful batches", async () => {
  const dialogues = [];
  const dictionary = {};
  for (let index = 0; index < 41; index += 1) {
    const text = `Short line ${index}`;
    dialogues.push(
      `Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,${text}`,
    );
    if (index < 40) dictionary[text] = `短字幕 ${index}`;
  }
  const body = [
    "[Script Info]",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...dialogues,
    "",
  ].join("\n");
  const run = await runCandidate({
    url: "https://vod-test.crunchyrollcdn.com/show-en.ass",
    body,
    dictionary,
    responsePlan(index) {
      return index === 1 ? { error: "second batch failed" } : null;
    },
  });
  assertEquals(run.requests.length, 2);
  assertMatch(run.result.body, /Short line 0\\N短字幕 0/);
  assertMatch(run.result.body, /Short line 39\\N短字幕 39/);
  assertEquals(run.result.body.includes("Short line 40\\N"), false);
});

Deno.test("README documents the isolated tvOS candidate true-device procedure", async () => {
  const readme = await Deno.readTextFile("README.md");
  assertMatch(readme, /DualSubs\.Crunchyroll\.tvOS-Candidate\.srmodule/);
  assertMatch(
    readme,
    /cdn\.jsdelivr\.net\/gh\/bluebearxv\/DualSubs\.Crunchyroll@main/,
  );
  assertMatch(readme, /停用.*稳定版/);
  assertMatch(readme, /启用.*tvOS Candidate/);
  assertMatch(readme, /HTTPS 解密/);
  assertMatch(readme, /强制退出.*Crunchyroll/);
  assertMatch(readme, /至少 60 秒/);
  assertMatch(readme, /m3u8.*mp4.*m4s.*ts.*aac/i);
});
