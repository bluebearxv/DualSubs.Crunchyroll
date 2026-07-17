const endpoint = "https://translate.googleapis.com/translate_a/single";
const inputs = [
  "Hello world",
  "Demon Emperor Arago once emerged from another world",
];
const payload = inputs.map((text, index) =>
  `__CRDS_${index}_BEGIN__\n${text}\n__CRDS_${index}_END__`
).join("\n");
const url = new URL(endpoint);
url.search = new URLSearchParams({
  client: "gtx",
  sl: "en",
  tl: "zh-CN",
  dt: "t",
  q: payload,
}).toString();

const response = await fetch(url);
if (!response.ok) {
  throw new Error(`Google Translate returned HTTP ${response.status}`);
}

const json = await response.json();
if (!Array.isArray(json?.[0])) {
  throw new Error("Google Translate returned an unexpected JSON structure");
}
const translated = json[0].map((segment) => segment?.[0] || "").join("");
for (let index = 0; index < inputs.length; index += 1) {
  for (const suffix of ["BEGIN", "END"]) {
    const marker = `__CRDS_${index}_${suffix}__`;
    if (translated.split(marker).length !== 2) {
      throw new Error(
        `Google Translate did not preserve ${marker} exactly once`,
      );
    }
  }
}
if (!/[\u3400-\u9fff]/.test(translated)) {
  throw new Error("Google Translate response does not contain Chinese output");
}

console.log(
  "Google live smoke passed: 2 inputs, exact batch markers, Chinese output.",
);
