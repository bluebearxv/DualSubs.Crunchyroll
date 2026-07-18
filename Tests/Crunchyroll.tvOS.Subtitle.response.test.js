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
