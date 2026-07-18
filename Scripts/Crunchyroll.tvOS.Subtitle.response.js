(function () {
  "use strict";

  var GOOGLE_ENDPOINT = "https://translate.googleapis.com/translate_a/single";
  var TARGET_LANGUAGE = "zh-CN";
  var originalBody = $response && typeof $response.body === "string"
    ? $response.body
    : "";
  var requestURL = $request && typeof $request.url === "string"
    ? $request.url
    : "";

  function finishOriginal() {
    $done({});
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
    if (!headers) return "";
    for (key in headers) {
      if (Object.prototype.hasOwnProperty.call(headers, key) &&
          key.toLowerCase() === name.toLowerCase()) {
        return String(headers[key]);
      }
    }
    return "";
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
    var lower = url.toLowerCase();
    var boundary = "(?=$|[^a-z0-9])";
    var prefix = "(?:^|[^a-z0-9])";
    var mappings = [
      ["en-(?:us|gb)", "en"],
      ["ja-jp", "ja"],
      ["es-(?:419|es)", "es"],
      ["pt-br", "pt"],
      ["fr-fr", "fr"],
      ["de-de", "de"],
      ["it-it", "it"],
      ["en", "en"],
      ["ja", "ja"],
      ["es(?:-[a-z0-9]+)?", "es"],
      ["pt(?:-[a-z0-9]+)?", "pt"],
      ["fr(?:-[a-z0-9]+)?", "fr"],
      ["de(?:-[a-z0-9]+)?", "de"],
      ["it(?:-[a-z0-9]+)?", "it"]
    ];
    var index;
    for (index = 0; index < mappings.length; index += 1) {
      if (new RegExp(prefix + mappings[index][0] + boundary).test(lower)) {
        return mappings[index][1];
      }
    }
    return "auto";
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

  function visibleAssText(text) {
    return text.replace(/\{[^}]*\}/g, "")
      .replace(/\\[Nn]/g, " ")
      .replace(/\\h/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function collectAss(body) {
    var split = splitLines(body);
    var section = "";
    var records = [];
    var index;
    for (index = 0; index < split.lines.length; index += 1) {
      var sectionMatch = split.lines[index].match(/^\s*\[([^\]]+)\]\s*$/);
      var dialogueMatch;
      var fields;
      var source;
      if (sectionMatch) {
        section = sectionMatch[1].toLowerCase();
        continue;
      }
      if (section !== "events") continue;
      dialogueMatch = split.lines[index].match(/^(Dialogue:\s*)(.*)$/i);
      if (!dialogueMatch) continue;
      fields = dialogueMatch[2].split(",");
      if (fields.length < 10) continue;
      source = visibleAssText(fields.slice(9).join(","));
      if (!source) continue;
      records.push({
        lineIndex: index,
        prefix: dialogueMatch[1],
        metadata: fields.slice(0, 9),
        originalText: fields.slice(9).join(","),
        source: source
      });
    }
    return { split: split, records: records };
  }

  function googleURL(sourceLanguage, items) {
    var parts = [];
    var index;
    for (index = 0; index < items.length; index += 1) {
      parts.push("__CRT_" + index + "_BEGIN__\n" + items[index] + "\n__CRT_" + index + "_END__");
    }
    return GOOGLE_ENDPOINT + "?client=gtx&sl=" + encodeURIComponent(sourceLanguage) +
      "&tl=" + encodeURIComponent(TARGET_LANGUAGE) + "&dt=t&q=" +
      encodeURIComponent(parts.join("\n"));
  }

  function parseTranslations(data, items) {
    var parsed = JSON.parse(data);
    var segments = parsed && parsed[0];
    var output = "";
    var translations = {};
    var index;
    var match;
    if (!Array.isArray(segments)) return null;
    for (index = 0; index < segments.length; index += 1) {
      if (segments[index] && typeof segments[index][0] === "string") {
        output += segments[index][0];
      }
    }
    for (index = 0; index < items.length; index += 1) {
      match = output.match(new RegExp(
        "__CRT_" + index + "_BEGIN__\\s*([\\s\\S]*?)\\s*__CRT_" + index + "_END__"
      ));
      if (!match || !match[1].trim()) return null;
      translations[items[index]] = match[1].trim();
    }
    return translations;
  }

  function rebuildAss(parsed, translations) {
    var index;
    var output = "";
    for (index = 0; index < parsed.records.length; index += 1) {
      var record = parsed.records[index];
      var translation = translations[record.source];
      if (!translation) continue;
      parsed.split.lines[record.lineIndex] = record.prefix +
        record.metadata.join(",") + "," + record.originalText + "\\N" +
        translation.replace(/\r\n|\r|\n/g, "\\N");
    }
    for (index = 0; index < parsed.split.lines.length; index += 1) {
      output += parsed.split.lines[index] + parsed.split.endings[index];
    }
    return output;
  }

  function run() {
    var format = detectFormat(
      requestURL,
      $response && $response.headers ? $response.headers : {},
      originalBody
    );
    var parsed;
    var items = [];
    var seen = {};
    var index;
    var sourceLanguage;
    if (format !== "ass") return finishOriginal();
    parsed = collectAss(originalBody);
    for (index = 0; index < parsed.records.length; index += 1) {
      if (!seen[parsed.records[index].source]) {
        seen[parsed.records[index].source] = true;
        items.push(parsed.records[index].source);
      }
    }
    if (!items.length) return finishOriginal();
    sourceLanguage = detectSourceLanguage(requestURL);
    $httpClient.get(
      { url: googleURL(sourceLanguage, items), timeout: 30 },
      function (error, response, data) {
        var status = response && (response.status || response.statusCode);
        var translations;
        if (error || (status && status !== 200) || typeof data !== "string") {
          return finishOriginal();
        }
        try {
          translations = parseTranslations(data, items);
          if (!translations) return finishOriginal();
          $done({ body: rebuildAss(parsed, translations) });
        } catch (_error) {
          finishOriginal();
        }
      }
    );
  }

  try {
    if (!originalBody || looksBinary(originalBody)) return finishOriginal();
    run();
  } catch (_error) {
    finishOriginal();
  }
}());
