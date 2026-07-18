(function () {
  "use strict";

  var GOOGLE_ENDPOINT = "https://translate.googleapis.com/translate_a/single";
  var TARGET_LANGUAGE = "zh-CN";
  var CACHE_KEY = "DualSubs.Crunchyroll.tvOS.cache.v1";
  var PROCESSED_KEY = "DualSubs.Crunchyroll.tvOS.processed.v1";
  var MAX_ITEMS = 40;
  var MAX_URL_LENGTH = 5000;
  var CACHE_LIMIT = 500;
  var PROCESSED_LIMIT = 100;
  var originalBody = $response && typeof $response.body === "string"
    ? $response.body
    : "";
  var originalHeaders = $response && $response.headers
    ? $response.headers
    : {};
  var requestURL = $request && typeof $request.url === "string"
    ? $request.url
    : "";
  var finished = false;

  function done(result) {
    if (finished) return;
    finished = true;
    $done(result);
  }

  function finishOriginal() {
    done({});
  }

  function looksBinary(text) {
    var controls = 0;
    var sample = text.slice(0, 4096);
    var index;
    var code;
    if (sample.indexOf("\u0000") !== -1) return true;
    for (index = 0; index < sample.length; index += 1) {
      code = sample.charCodeAt(index);
      if (code < 9 || (code > 13 && code < 32)) controls += 1;
    }
    return sample.length > 0 && controls / sample.length > 0.02;
  }

  function headerValue(headers, name) {
    var key;
    for (key in headers) {
      if (Object.prototype.hasOwnProperty.call(headers, key) &&
          key.toLowerCase() === name.toLowerCase()) {
        return String(headers[key]);
      }
    }
    return "";
  }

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

  function detectFormat(url, headers, body) {
    var path = url.split("?")[0];
    var type = headerValue(headers, "content-type").toLowerCase();
    var text = body.replace(/^\uFEFF/, "");
    if (/\.(?:ass|ssa)$/i.test(path)) return "ass";
    if (/\.(?:vtt|webvtt)$/i.test(path)) return "vtt";
    if (/text\/(?:x-)?(?:ass|ssa)|application\/(?:x-)?(?:ass|ssa)/i.test(type)) return "ass";
    if (/text\/vtt/i.test(type)) return "vtt";
    if ((/\[Script Info\]/i.test(text) || /\[Events\]/i.test(text)) &&
        /^Dialogue:/im.test(text)) return "ass";
    if (/^WEBVTT(?:\s|$)/i.test(text) ||
        /^\s*\d{2,}:\d{2}(?::\d{2})?\.\d{3}\s+-->\s+\d{2,}:\d{2}(?::\d{2})?\.\d{3}/m.test(text)) {
      return "vtt";
    }
    return "";
  }

  function detectSourceLanguage(url) {
    var path = url.split(/[?#]/)[0]
      .replace(/^[a-z][a-z0-9+.-]*:\/\/[^\/]+/i, "")
      .toLowerCase();
    var filename = path.slice(path.lastIndexOf("/") + 1);
    var mappings = [
      [/[^a-z0-9]en-(?:us|gb)(?=$|[^a-z0-9])/, "en"],
      [/[^a-z0-9]ja-jp(?=$|[^a-z0-9])/, "ja"],
      [/[^a-z0-9]es-(?:419|es)(?=$|[^a-z0-9])/, "es"],
      [/[^a-z0-9]pt-br(?=$|[^a-z0-9])/, "pt"],
      [/[^a-z0-9]fr-fr(?=$|[^a-z0-9])/, "fr"],
      [/[^a-z0-9]de-de(?=$|[^a-z0-9])/, "de"],
      [/[^a-z0-9]it-it(?=$|[^a-z0-9])/, "it"],
      [/[^a-z0-9]en(?=$|[^a-z0-9])/, "en"],
      [/[^a-z0-9]ja(?=$|[^a-z0-9])/, "ja"],
      [/[^a-z0-9]es(?:-[a-z0-9]+)?(?=$|[^a-z0-9])/, "es"],
      [/[^a-z0-9]pt(?:-[a-z0-9]+)?(?=$|[^a-z0-9])/, "pt"],
      [/[^a-z0-9]fr(?:-[a-z0-9]+)?(?=$|[^a-z0-9])/, "fr"],
      [/[^a-z0-9]de(?:-[a-z0-9]+)?(?=$|[^a-z0-9])/, "de"],
      [/[^a-z0-9]it(?:-[a-z0-9]+)?(?=$|[^a-z0-9])/, "it"]
    ];
    var index;

    function match(value) {
      for (index = 0; index < mappings.length; index += 1) {
        if (mappings[index][0].test("/" + value)) return mappings[index][1];
      }
      return "";
    }

    return match(filename) || match(path) || "auto";
  }

  function splitLines(text) {
    var result = { lines: [], endings: [] };
    var start = 0;
    var index = 0;
    var ending;
    while (index < text.length) {
      if (text.charAt(index) !== "\r" && text.charAt(index) !== "\n") {
        index += 1;
        continue;
      }
      result.lines.push(text.slice(start, index));
      if (text.charAt(index) === "\r" && text.charAt(index + 1) === "\n") {
        ending = "\r\n";
        index += 2;
      } else {
        ending = text.charAt(index);
        index += 1;
      }
      result.endings.push(ending);
      start = index;
    }
    if (start < text.length || !result.lines.length) {
      result.lines.push(text.slice(start));
      result.endings.push("");
    }
    return result;
  }

  function defaultEnding(split) {
    var index;
    for (index = 0; index < split.endings.length; index += 1) {
      if (split.endings[index]) return split.endings[index];
    }
    return "\n";
  }

  function fingerprint(text) {
    var hash = 2166136261;
    var index;
    for (index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul
        ? Math.imul(hash, 16777619)
        : ((hash * 16777619) >>> 0);
    }
    return (hash >>> 0).toString(16) + ":" + text.length;
  }

  function readEnvelope(key, empty) {
    var stored;
    var parsed;
    if (typeof $persistentStore === "undefined" || !$persistentStore.read) return empty;
    try {
      stored = $persistentStore.read(key);
      if (!stored) return empty;
      parsed = JSON.parse(stored);
      if (parsed.version !== 1 || !Array.isArray(parsed.entries)) return empty;
      if (typeof parsed.sequence !== "number") parsed.sequence = 0;
      return parsed;
    } catch (_error) {
      return empty;
    }
  }

  function writeEnvelope(key, envelope) {
    if (typeof $persistentStore === "undefined" || !$persistentStore.write) return;
    try {
      $persistentStore.write(JSON.stringify(envelope), key);
    } catch (_error) {
      return;
    }
  }

  function loadProcessed() {
    return readEnvelope(PROCESSED_KEY, { version: 1, sequence: 0, entries: [] });
  }

  function wasProcessed(envelope, value) {
    var index;
    for (index = 0; index < envelope.entries.length; index += 1) {
      if (envelope.entries[index] && envelope.entries[index].value === value) return true;
    }
    return false;
  }

  function rememberProcessed(envelope, value) {
    envelope.sequence += 1;
    envelope.entries.push({ value: value, used: envelope.sequence });
    envelope.entries.sort(function (left, right) { return left.used - right.used; });
    if (envelope.entries.length > PROCESSED_LIMIT) {
      envelope.entries = envelope.entries.slice(envelope.entries.length - PROCESSED_LIMIT);
    }
    writeEnvelope(PROCESSED_KEY, envelope);
  }

  function cacheTuple(sourceLanguage, text) {
    return sourceLanguage + "\u001f" + TARGET_LANGUAGE + "\u001f" + text;
  }

  function loadCache() {
    return readEnvelope(CACHE_KEY, { version: 1, sequence: 0, entries: [] });
  }

  function cacheMap(cache) {
    var map = Object.create(null);
    var index;
    for (index = 0; index < cache.entries.length; index += 1) {
      if (cache.entries[index] && typeof cache.entries[index].key === "string" &&
          typeof cache.entries[index].translation === "string") {
        map[cache.entries[index].key] = cache.entries[index];
      }
    }
    return map;
  }

  function saveCache(cache) {
    cache.entries.sort(function (left, right) { return left.used - right.used; });
    if (cache.entries.length > CACHE_LIMIT) {
      cache.entries = cache.entries.slice(cache.entries.length - CACHE_LIMIT);
    }
    writeEnvelope(CACHE_KEY, cache);
  }

  function parseAssFormat(line) {
    var match = line.match(/^\s*Format:\s*(.*)$/i);
    var names;
    var styleIndex = -1;
    var textIndex = -1;
    var textCount = 0;
    var index;
    if (!match) return null;
    names = match[1].split(",");
    for (index = 0; index < names.length; index += 1) {
      names[index] = names[index].trim().toLowerCase();
      if (names[index] === "style") styleIndex = index;
      if (names[index] === "text") {
        textIndex = index;
        textCount += 1;
      }
    }
    if (textCount !== 1) return null;
    return {
      count: names.length,
      styleIndex: styleIndex,
      textIndex: textIndex,
      textIsLast: textIndex === names.length - 1
    };
  }

  function standardAssFormat() {
    return { count: 10, styleIndex: 3, textIndex: 9, textIsLast: true };
  }

  function parseAssDialogue(line, format) {
    var match = line.match(/^(Dialogue:\s*)(.*)$/i);
    var before = [];
    var cursor = 0;
    var comma;
    var index;
    if (!match || !format || !format.textIsLast) return null;
    for (index = 0; index < format.textIndex; index += 1) {
      comma = match[2].indexOf(",", cursor);
      if (comma < 0) return null;
      before.push(match[2].slice(cursor, comma));
      cursor = comma + 1;
    }
    return {
      prefix: match[1],
      fieldsBeforeText: before,
      originalText: match[2].slice(cursor),
      style: format.styleIndex >= 0 && format.styleIndex < before.length
        ? before[format.styleIndex]
        : ""
    };
  }

  function visibleAssText(text) {
    var output = "";
    var drawing = false;
    var lastIndex = 0;
    var overridePattern = /\{([^}]*)\}/g;
    var overrideMatch;
    var drawingPattern;
    var drawingMatch;
    while ((overrideMatch = overridePattern.exec(text)) !== null) {
      if (!drawing) output += text.slice(lastIndex, overrideMatch.index);
      drawingPattern = /\\p(\d+)/gi;
      while ((drawingMatch = drawingPattern.exec(overrideMatch[1])) !== null) {
        drawing = Number(drawingMatch[1]) > 0;
      }
      lastIndex = overridePattern.lastIndex;
    }
    if (!drawing) output += text.slice(lastIndex);
    return output.replace(/\\[Nn]/g, " ")
      .replace(/\\h/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function isTranslatable(text) {
    return /[A-Za-z0-9\u00c0-\u024f\u3040-\u30ff\u3400-\u9fff]/.test(text);
  }

  function collectAss(body) {
    var split = splitLines(body);
    var records = [];
    var section = "";
    var format = standardAssFormat();
    var index;
    var skipStyles = {
      signs: true,
      sign: true,
      op: true,
      ed: true,
      song: true,
      karaoke: true
    };
    for (index = 0; index < split.lines.length; index += 1) {
      var sectionMatch = split.lines[index].match(/^\s*\[([^\]]+)\]\s*$/);
      var declaredFormat;
      var dialogue;
      var source;
      if (sectionMatch) {
        section = sectionMatch[1].toLowerCase();
        if (section === "events") format = standardAssFormat();
        continue;
      }
      if (section !== "events") continue;
      if (/^\s*Format:/i.test(split.lines[index])) {
        declaredFormat = parseAssFormat(split.lines[index]);
        format = declaredFormat;
        continue;
      }
      dialogue = parseAssDialogue(split.lines[index], format);
      if (!dialogue || skipStyles[dialogue.style.trim().toLowerCase()]) continue;
      source = visibleAssText(dialogue.originalText);
      if (!source || !isTranslatable(source)) continue;
      records.push({
        source: source,
        lineIndex: index,
        dialogue: dialogue
      });
    }
    return {
      records: records,
      render: function (translations) {
        var output = "";
        var recordIndex;
        var lineIndex;
        for (recordIndex = 0; recordIndex < records.length; recordIndex += 1) {
          var record = records[recordIndex];
          var translation = translations[record.source];
          if (!translation) continue;
          split.lines[record.lineIndex] = record.dialogue.prefix +
            record.dialogue.fieldsBeforeText.join(",") + "," +
            record.dialogue.originalText + "\\N" +
            translation.replace(/\r\n|\r|\n/g, "\\N");
        }
        for (lineIndex = 0; lineIndex < split.lines.length; lineIndex += 1) {
          output += split.lines[lineIndex] + split.endings[lineIndex];
        }
        return output;
      }
    };
  }

  function isVttTiming(line) {
    return /^\s*\d{2,}:\d{2}(?::\d{2})?\.\d{3}\s+-->\s+\d{2,}:\d{2}(?::\d{2})?\.\d{3}(?:\s+.*)?$/.test(line);
  }

  function cleanVttText(lines) {
    return lines.join(" ")
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function collectVtt(body) {
    var split = splitLines(body);
    var records = [];
    var start = 0;
    var index;
    var ending = defaultEnding(split);
    while (start < split.lines.length) {
      var end = start;
      var first;
      var timingIndex = -1;
      var payloadStart;
      var source;
      while (end < split.lines.length && split.lines[end].trim() !== "") end += 1;
      first = split.lines[start]
        ? split.lines[start].replace(/^\uFEFF/, "").trim()
        : "";
      if (first && !/^WEBVTT(?:\s|$)/i.test(first) &&
          !/^(?:NOTE|STYLE|REGION)(?:\s|$)/i.test(first)) {
        for (index = start; index < end; index += 1) {
          if (isVttTiming(split.lines[index])) {
            timingIndex = index;
            break;
          }
        }
        payloadStart = timingIndex + 1;
        if (timingIndex >= 0 && payloadStart < end) {
          source = cleanVttText(split.lines.slice(payloadStart, end));
          if (source && isTranslatable(source)) {
            records.push({ source: source, insertAfter: end - 1 });
          }
        }
      }
      start = end + 1;
    }
    return {
      records: records,
      render: function (translations) {
        var append = Object.create(null);
        var recordIndex;
        var lineIndex;
        var output = "";
        for (recordIndex = 0; recordIndex < records.length; recordIndex += 1) {
          if (translations[records[recordIndex].source]) {
            append[records[recordIndex].insertAfter] =
              translations[records[recordIndex].source].replace(/\r\n|\r|\n/g, " ");
          }
        }
        for (lineIndex = 0; lineIndex < split.lines.length; lineIndex += 1) {
          if (append[lineIndex]) {
            output += split.lines[lineIndex] +
              (split.endings[lineIndex] || ending) + append[lineIndex] +
              (split.endings[lineIndex] ? split.endings[lineIndex] : "");
          } else {
            output += split.lines[lineIndex] + split.endings[lineIndex];
          }
        }
        return output;
      }
    };
  }

  function makePayload(items) {
    var parts = [];
    var index;
    for (index = 0; index < items.length; index += 1) {
      parts.push("__CRT_" + index + "_BEGIN__\n" + items[index] +
        "\n__CRT_" + index + "_END__");
    }
    return parts.join("\n");
  }

  function makeGoogleURL(sourceLanguage, items) {
    return GOOGLE_ENDPOINT + "?client=gtx&sl=" + encodeURIComponent(sourceLanguage) +
      "&tl=" + encodeURIComponent(TARGET_LANGUAGE) + "&dt=t&q=" +
      encodeURIComponent(makePayload(items));
  }

  function makeBatches(sourceLanguage, items) {
    var batches = [];
    var current = [];
    var index;
    for (index = 0; index < items.length; index += 1) {
      if (makeGoogleURL(sourceLanguage, [items[index]]).length > MAX_URL_LENGTH) continue;
      if (current.length >= MAX_ITEMS ||
          (current.length &&
           makeGoogleURL(sourceLanguage, current.concat([items[index]])).length > MAX_URL_LENGTH)) {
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
      if (segments[index] && typeof segments[index][0] === "string") {
        output += segments[index][0];
      }
    }
    return output;
  }

  function parseBatchResult(output, items) {
    var translations = Object.create(null);
    var markers = output.match(/__CRT_\d+_(?:BEGIN|END)__/g) || [];
    var previousEnd = -1;
    var index;
    if (markers.length !== items.length * 2) return null;
    for (index = 0; index < items.length; index += 1) {
      var begin = "__CRT_" + index + "_BEGIN__";
      var end = "__CRT_" + index + "_END__";
      var beginAt = output.indexOf(begin);
      var endAt = output.indexOf(end);
      var value;
      if (output.split(begin).length !== 2 || output.split(end).length !== 2 ||
          beginAt <= previousEnd || endAt <= beginAt) return null;
      value = output.slice(beginAt + begin.length, endAt).trim();
      if (!value) return null;
      translations[items[index]] = value;
      previousEnd = endAt + end.length;
    }
    return translations;
  }

  function translateBatch(sourceLanguage, items, callback) {
    $httpClient.get(
      { url: makeGoogleURL(sourceLanguage, items), timeout: 30 },
      function (error, response, data) {
        var status = response && (response.status || response.statusCode);
        if (error || (status && status !== 200) || typeof data !== "string") {
          callback(null);
          return;
        }
        try {
          callback(parseBatchResult(parseGoogleBody(data), items));
        } catch (_error) {
          callback(null);
        }
      }
    );
  }

  function run() {
    var processed = loadProcessed();
    var currentFingerprint = fingerprint(originalBody);
    var format;
    var parsed;
    var sourceLanguage;
    var cache;
    var cached;
    var translations = Object.create(null);
    var missing = [];
    var seen = Object.create(null);
    var batches;
    var batchIndex = 0;
    var index;

    if (wasProcessed(processed, currentFingerprint)) return finishOriginal();
    format = detectFormat(requestURL, originalHeaders, originalBody);
    if (!format) return finishOriginal();
    parsed = format === "ass" ? collectAss(originalBody) : collectVtt(originalBody);
    if (!parsed.records.length) return finishOriginal();
    sourceLanguage = detectSourceLanguage(requestURL);
    cache = loadCache();
    cached = cacheMap(cache);

    for (index = 0; index < parsed.records.length; index += 1) {
      var source = parsed.records[index].source;
      var key = cacheTuple(sourceLanguage, source);
      if (seen[source]) continue;
      seen[source] = true;
      if (cached[key]) {
        cache.sequence += 1;
        cached[key].used = cache.sequence;
        translations[source] = cached[key].translation;
      } else {
        missing.push(source);
      }
    }
    batches = makeBatches(sourceLanguage, missing);

    function finish() {
      var outputBody = parsed.render(translations);
      if (outputBody === originalBody) return finishOriginal();
      saveCache(cache);
      rememberProcessed(processed, fingerprint(outputBody));
      done({ body: outputBody, headers: repairedHeaders(originalHeaders) });
    }

    function nextBatch() {
      if (batchIndex >= batches.length) {
        finish();
        return;
      }
      var items = batches[batchIndex];
      translateBatch(sourceLanguage, items, function (result) {
        var itemIndex;
        if (result) {
          for (itemIndex = 0; itemIndex < items.length; itemIndex += 1) {
            var source = items[itemIndex];
            var key = cacheTuple(sourceLanguage, source);
            if (!result[source]) continue;
            translations[source] = result[source];
            cache.sequence += 1;
            cached[key] = {
              key: key,
              translation: result[source],
              used: cache.sequence
            };
            cache.entries.push(cached[key]);
          }
        }
        batchIndex += 1;
        nextBatch();
      });
    }

    if (!batches.length) {
      finish();
      return;
    }
    nextBatch();
  }

  try {
    if (!originalBody || looksBinary(originalBody)) return finishOriginal();
    run();
  } catch (_error) {
    finishOriginal();
  }
}());
