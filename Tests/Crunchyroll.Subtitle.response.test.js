function assertMatch(actual, expected, message) {
  if (!expected.test(actual)) {
    throw new Error(message || `Expected ${JSON.stringify(actual)} to match ${expected}`);
  }
}

function assertEquals(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(
      message || `Expected ${JSON.stringify(actual)} to equal ${JSON.stringify(expected)}`,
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

async function runScript({ body, dictionary = {}, storedCache = null, httpError = false }) {
  const source = await Deno.readTextFile("Scripts/Crunchyroll.Subtitle.response.js");
  const requests = [];
  const writes = [];

  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Shadowrocket script did not call $done")), 1000);
    const httpClient = {
      get(request, callback) {
        const url = typeof request === "string" ? request : request.url;
        requests.push(url);
        if (httpError) {
          queueMicrotask(() => callback(new Error("network failed"), null, null));
          return;
        }
        const sourceText = new URL(url).searchParams.get("q");
        const responseBody = makeGoogleBody(sourceText, dictionary);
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
  assertEquals(result.requests.length, 1, "all eligible dialogue should share one batch request");
});

Deno.test("preserves BOM, CRLF, sections, timing, and original formatting", async () => {
  const fixture = await Deno.readTextFile("Tests/fixtures/crunchyroll-sample.ass");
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
  assertEquals(/(^|[^\r])\n/.test(result.body), false, "must not introduce bare LF endings");
  assertMatch(result.body, /\[V4\+ Styles\]\r\n/);
  assertMatch(result.body, /0:00:01\.00,0:00:04\.00,Default,,0,0,0,,/);
  assertMatch(result.body, /\{\\i1\}First line\\NSecond line\{\\i0\}\\N丙\\N丁/);
});
