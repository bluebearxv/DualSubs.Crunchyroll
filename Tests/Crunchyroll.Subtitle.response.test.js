function assertMatch(actual, expected, message) {
  if (!expected.test(actual)) {
    throw new Error(message || `Expected ${JSON.stringify(actual)} to match ${expected}`);
  }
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
