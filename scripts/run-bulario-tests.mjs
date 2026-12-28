import { spawnSync } from "node:child_process";
const tests = [
  "test-bulario.mts",
  "test-bulario-admin.mts",
  "test-bulario-fichas.mts",
  "test-bulario-cards.mts",
  "test-bulario-contextos-lote2.mts",
  "test-bulario-infusao.mts",
  "test-bulario-contextos-lote3.mts",
  "test-bulario-seguranca-protocolos.mts",
  "test-bulario-console08.mts",
  "test-bulario-especies-card.mts",
];
for (const test of tests) {
  console.log(`\n=== ${test} ===`);
  const result = spawnSync(process.execPath, ["--import", "tsx", `scripts/${test}`], {
    encoding: "utf8",
  });
  process.stdout.write(result.stdout ?? "");
  process.stderr.write(result.stderr ?? "");
  if (result.status !== 0) {
    const detail = `${result.stdout ?? ""}\n${result.stderr ?? ""}`
      .split("\n")
      .filter(Boolean)
      .slice(-12)
      .join(" | ")
      .replace(/%/g, "%25")
      .replace(/\r/g, "%0D")
      .replace(/\n/g, "%0A");
    console.log(`::error title=${test}::${detail}`);
    process.exit(result.status ?? 1);
  }
}
