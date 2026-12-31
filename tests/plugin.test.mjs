import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (file) => readFileSync(root + file, "utf8");

// What ClawHub uploads: every file in the repo, minus the folders in .clawhubignore.
const skipped = existsSync(root + ".clawhubignore") ? read(".clawhubignore").split("\n").filter(Boolean) : [];
const uploaded = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" })
  .split("\n")
  .filter((file) => file && !skipped.some((folder) => file.startsWith(folder)));

test("AI apps can install the repo as a plugin, under the skill's name and the current version", () => {
  const plugin = JSON.parse(read(".claude-plugin/plugin.json"));
  assert.equal(plugin.name, /^name: (.+)$/m.exec(read("skills/first-try/SKILL.md"))[1]);
  assert.equal(plugin.version, JSON.parse(read("package.json")).version);
  assert.ok(plugin.description);
});

test("one command installs it in Claude Code, straight from this repo", () => {
  const { plugins } = JSON.parse(read(".claude-plugin/marketplace.json"));
  const { name, description } = JSON.parse(read(".claude-plugin/plugin.json"));
  assert.deepEqual(plugins.map((p) => [p.name, p.source, p.description]), [[name, "./", description]]);
  assert.ok(read("README.md").includes(`claude plugin install ${name} --marketplace pact0-ai/first-try`));
});

test("no two test pages share a name, or one of them would never be seen", () => {
  const names = read("tests/pages/server.mjs").match(/^  "\/[^"]*"(?=:)/gm);
  assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), []);
});

test("the plugin holds the whole skill and fits ClawHub's 4 MB upload", () => {
  const skill = execFileSync("git", ["ls-files", "skills"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  assert.ok(skill.length > 0);
  for (const file of skill) assert.ok(uploaded.includes(file), `${file} is left out`);
  const bytes = uploaded.reduce((sum, file) => sum + statSync(root + file).size, 0);
  assert.ok(bytes < 4_000_000, `${bytes} bytes`);
});

test("README links still work where only the uploaded files exist", () => {
  const links = [...read("README.md").matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1]);
  assert.ok(links.length > 0);
  for (const link of links) assert.ok(link.startsWith("https://") || uploaded.includes(link), link);
});

// Claude Code runs a command without asking when one of these rules matches it, and a * matches any text. With a star
// before the file name, `node -e "<any code>" first-try.mjs` would match too, and the visitor reads strangers' pages.
test("the skill pre-approves its own tool and no other command", () => {
  const allowed = /^allowed-tools: (.+)$/m.exec(read("skills/first-try/SKILL.md"))[1];
  const commands = [...allowed.matchAll(/Bash\(([^)]*)\)/g)].map((match) => match[1]);
  assert.ok(commands.length > 0);
  for (const command of commands) assert.match(command, /^node (")?\$\{CLAUDE_SKILL_DIR\}\/first-try\.mjs\1 \*$/, command);
});
