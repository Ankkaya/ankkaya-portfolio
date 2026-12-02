import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Read committed bytes so Windows checkout line endings never affect the manifest.
const mode = process.argv[2];
if (!["package", "upload"].includes(mode)) throw new Error("Expected package or upload");
const git = (...args) => execFileSync("git", args, { maxBuffer: 128 * 1024 * 1024 });
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const options = ["-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes"];
const ssh = command => execFileSync("ssh", [...options, "tencent", command], { encoding: "utf8" }).trim();
const cache = "/opt/ankkaya-portfolio/assets";
const existing = mode === "upload"
  ? new Set(ssh(`install -d -m 0755 ${cache} && find ${cache} -maxdepth 1 -type f -printf '%f\\n'`).split("\n"))
  : new Set();
const manifest = [];
const pending = new Set();
const temp = mkdtempSync(path.join(tmpdir(), "portfolio-assets-"));
try {
  const entries = git("ls-tree", "-rz", "HEAD", "public/").toString().split("\0").filter(Boolean);
  for (const entry of entries) {
    const match = /^100(?:644|755) blob ([a-f0-9]+)\tpublic\/(.+)$/u.exec(entry);
    if (!match) throw new Error("Unsupported entry in public/");
    const [, object, filename] = match;
    const bytes = git("cat-file", "blob", object);
    const hash = digest(bytes);
    manifest.push({ filename, hash });
    if (mode === "package") {
      const exported = path.join("out", filename);
      if (digest(readFileSync(exported)) !== hash) throw new Error("Export mismatch: " + filename);
      unlinkSync(exported);
    } else if (!existing.has(hash) && !pending.has(hash)) {
      writeFileSync(path.join(temp, hash), bytes);
      pending.add(hash);
    }
  }
  if (mode === "package") {
    writeFileSync("out/portfolio-assets.json", JSON.stringify(manifest));
  } else if (pending.size) {
    const stage = ssh(`mktemp -d ${cache}/.upload.XXXXXXXX`);
    if (!/^\/opt\/ankkaya-portfolio\/assets\/\.upload\.[a-zA-Z0-9]+$/.test(stage)) throw new Error("Invalid staging directory");
    try {
      // Short relative names also fit Windows command line limits.
      const hashes = [...pending];
      for (let i = 0; i < hashes.length; i += 32) {
        execFileSync("scp", [...options, "-q", ...hashes.slice(i, i + 32), `tencent:${stage}/`], { cwd: temp, stdio: "inherit" });
      }
      ssh(`set -eu; cd ${stage}; for f in *; do test "\$(sha256sum "$f" | cut -d' ' -f1)" = "$f"; chmod 0444 "$f"; mv -n -- "$f" ../; done`);
    } finally {
      ssh(`find ${stage} -maxdepth 1 -type f -delete && rmdir ${stage}`);
    }
  }
  console.log(`${manifest.length} public files, ${pending.size} new blobs (${mode})`);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
