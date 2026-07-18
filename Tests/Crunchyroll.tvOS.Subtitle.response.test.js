function assertMatch(actual, expected, message) {
  if (!expected.test(actual)) {
    throw new Error(message || `${JSON.stringify(actual)} did not match ${expected}`);
  }
}

function assertEquals(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(
      message ||
        `Expected ${JSON.stringify(actual)} to equal ${JSON.stringify(expected)}`,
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
      return `__CRT_${index}_BEGIN__\n${dictionary[text]}\n__CRT_${index}_END__`;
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
        if (httpError) {
          queueMicrotask(() =>
            callback(new Error("network failed"), null, null)
          );
          return;
        }
        const payload = new URL(requestURL).searchParams.get("q");
        const responseBody = rawResponseBody === null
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
      url: `https://vod-test.crunchyrollcdn.com/captions/show-${tag}.ass?token=redacted`,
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
