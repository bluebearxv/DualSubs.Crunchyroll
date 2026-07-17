(function () {
  "use strict";

  var GOOGLE_ENDPOINT = "https://translate.googleapis.com/translate_a/single";
  var MAX_URL_LENGTH = 6000;
  var CACHE_KEY = "DualSubs.Crunchyroll.cache.v1";
  var CACHE_LIMIT = 500;
  var originalBody = $response && typeof $response.body === "string" ? $response.body : "";

  if (!originalBody) {
    $done({ body: originalBody });
    return;
  }

  function parseDialogue(line) {
    var match = line.match(/^(Dialogue:\s*)(.*)$/i);
    var fields;
    if (!match) return null;
    fields = match[2].split(",");
    if (fields.length < 10) return null;
    return {
      prefix: match[1],
      metadata: fields.slice(0, 9),
      text: fields.slice(9).join(",")
    };
  }

  function visibleText(text) {
    return text
      .replace(/\{[^}]*\}/g, "")
      .replace(/\\[Nn]/g, "\n")
      .replace(/\\h/g, " ")
      .replace(/\\[ibu](?:0|1)?/gi, "")
      .trim();
  }

  function isTranslatable(text) {
    return /[A-Za-z0-9]/.test(text);
  }

  function makePayload(items) {
    var parts = [];
    var index;
    for (index = 0; index < items.length; index += 1) {
      parts.push("__CRDS_" + index + "_BEGIN__\n" + items[index] + "\n__CRDS_" + index + "_END__");
    }
    return parts.join("\n");
  }

  function makeURL(payload) {
    return GOOGLE_ENDPOINT +
      "?client=gtx&sl=en&tl=zh-CN&dt=t&q=" + encodeURIComponent(payload);
  }

  function makeBatches(items) {
    var batches = [];
    var current = [];
    var index;
    for (index = 0; index < items.length; index += 1) {
      if (current.length && makeURL(makePayload(current.concat([items[index]]))).length > MAX_URL_LENGTH) {
        batches.push(current);
        current = [];
      }
      current.push(items[index]);
    }
    if (current.length) batches.push(current);
    return batches;
  }

  function translatedBody(data) {
    var parsed = JSON.parse(data);
    var segments = parsed && parsed[0];
    var output = "";
    var index;
    if (!Array.isArray(segments)) throw new Error("Unexpected Google response");
    for (index = 0; index < segments.length; index += 1) {
      if (segments[index] && typeof segments[index][0] === "string") {
        output += segments[index][0];
      }
    }
    return output;
  }

  function parseBatchResult(output, items) {
    var translations = {};
    var index;
    var match;
    var pattern;
    for (index = 0; index < items.length; index += 1) {
      pattern = new RegExp(
        "__CRDS_" + index + "_BEGIN__\\s*([\\s\\S]*?)\\s*__CRDS_" + index + "_END__"
      );
      match = output.match(pattern);
      if (!match || !match[1].trim()) return null;
      translations[items[index]] = match[1].trim();
    }
    return translations;
  }

  function translateBatch(items, callback) {
    var payload = makePayload(items);
    $httpClient.get({ url: makeURL(payload), timeout: 30 }, function (error, response, data) {
      var status = response && (response.status || response.statusCode);
      var output;
      var parsed;
      if (error || (status && status !== 200) || typeof data !== "string") {
        callback(null);
        return;
      }
      try {
        output = translatedBody(data);
        parsed = parseBatchResult(output, items);
        callback(parsed);
      } catch (_error) {
        callback(null);
      }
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
      if (parsed.version !== 1 || !Array.isArray(parsed.entries)) return empty;
      if (typeof parsed.sequence !== "number") parsed.sequence = 0;
      return parsed;
    } catch (_error) {
      return empty;
    }
  }

  function saveCache(cache) {
    if (typeof $persistentStore === "undefined" || !$persistentStore.write) return;
    try {
      cache.entries.sort(function (left, right) { return left.used - right.used; });
      if (cache.entries.length > CACHE_LIMIT) {
        cache.entries = cache.entries.slice(cache.entries.length - CACHE_LIMIT);
      }
      $persistentStore.write(JSON.stringify(cache), CACHE_KEY);
    } catch (_error) {
      // Cache failures must not affect subtitle playback.
    }
  }

  var hasBom = originalBody.charCodeAt(0) === 0xfeff;
  var body = hasBom ? originalBody.slice(1) : originalBody;
  var lineEnding = body.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
  var lines = body.split(/\r\n|\n|\r/);
  var records = [];
  var unique = [];
  var seen = Object.create(null);
  var cache = loadCache();
  var cacheEntries = Object.create(null);
  var translations = Object.create(null);
  var section = "";
  var lineIndex;
  var cacheIndex;

  for (cacheIndex = 0; cacheIndex < cache.entries.length; cacheIndex += 1) {
    if (cache.entries[cacheIndex] &&
        typeof cache.entries[cacheIndex].source === "string" &&
        typeof cache.entries[cacheIndex].translation === "string") {
      cacheEntries[cache.entries[cacheIndex].source] = cache.entries[cacheIndex];
    }
  }

  for (lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    var sectionMatch = lines[lineIndex].match(/^\s*\[([^\]]+)\]\s*$/);
    var dialogue;
    var source;
    if (sectionMatch) {
      section = sectionMatch[1].toLowerCase();
      continue;
    }
    if (section !== "events") continue;
    dialogue = parseDialogue(lines[lineIndex]);
    if (!dialogue || dialogue.metadata[3].trim().toLowerCase() === "signs") continue;
    source = visibleText(dialogue.text);
    if (!source || !isTranslatable(source)) continue;
    records.push({ lineIndex: lineIndex, dialogue: dialogue, source: source });
    if (!seen[source]) {
      seen[source] = true;
      if (cacheEntries[source]) {
        cache.sequence += 1;
        cacheEntries[source].used = cache.sequence;
        translations[source] = cacheEntries[source].translation;
      } else {
        unique.push(source);
      }
    }
  }

  if (!records.length) {
    $done({ body: originalBody });
    return;
  }

  var batches = makeBatches(unique);
  var batchIndex = 0;

  function finish() {
    var index;
    var record;
    var translation;
    for (index = 0; index < records.length; index += 1) {
      record = records[index];
      translation = translations[record.source];
      if (!translation) continue;
      lines[record.lineIndex] = record.dialogue.prefix +
        record.dialogue.metadata.join(",") + "," + record.dialogue.text +
        "\\N" + translation.replace(/\r\n|\r|\n/g, "\\N");
    }
    saveCache(cache);
    $done({ body: (hasBom ? "\uFEFF" : "") + lines.join(lineEnding) });
  }

  function nextBatch() {
    if (batchIndex >= batches.length) {
      finish();
      return;
    }
    translateBatch(batches[batchIndex], function (result) {
      var key;
      if (result) {
        for (key in result) {
          if (Object.prototype.hasOwnProperty.call(result, key)) {
            translations[key] = result[key];
            cache.sequence += 1;
            cacheEntries[key] = {
              source: key,
              translation: result[key],
              used: cache.sequence
            };
            cache.entries.push(cacheEntries[key]);
          }
        }
      }
      batchIndex += 1;
      nextBatch();
    });
  }

  nextBatch();
}());
