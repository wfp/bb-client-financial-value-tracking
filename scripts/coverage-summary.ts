import { existsSync, readFileSync, appendFileSync } from "node:fs";

interface Metric {
  total: number;
  covered: number;
  pct: number;
}

const SUMMARY_PATH = "./coverage/coverage-summary.json";

function write(md: string): void {
  const out = process.env.GITHUB_STEP_SUMMARY;
  if (out) appendFileSync(out, md);
  else process.stdout.write(md);
}

function indicator(pct: number): string {
  if (pct >= 80) return "🟢";
  if (pct >= 60) return "🟡";
  return "🔴";
}

if (!existsSync(SUMMARY_PATH)) {
  write("### Coverage report not generated\n");
  process.exit(0);
}

const METRICS = ["lines", "statements", "functions", "branches"] as const;

const total = JSON.parse(readFileSync(SUMMARY_PATH, "utf8")).total as Record<string, Metric>;

let md = "## Code Coverage\n\n";
md += "| Metric | | Covered / Total | Percentage |\n";
md += "| :--- | :---: | :---: | :---: |\n";

for (const key of METRICS) {
  const metric = total[key];
  if (!metric) continue;
  const name = key.charAt(0).toUpperCase() + key.slice(1);
  md += `| **${name}** | ${indicator(metric.pct)} | ${metric.covered} / ${metric.total} | \`${metric.pct}%\` |\n`;
}

write(md);
