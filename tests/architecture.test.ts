// docs/architecture.html is drawn from the code as built. Every label that names code carries data-src; this test resolves each one,
// so renaming a file, a function or a constant breaks the build here instead of leaving the diagram quietly wrong.
//   path             the file or directory exists
//   path#symbol      the file contains `symbol` as a whole word
//   path~literal     the file contains the literal (%20 = space, %22 = ")
import { describe, expect, it } from "vitest";
import { closeSync, existsSync, fstatSync, openSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const HTML = readFileSync("docs/architecture.html", "utf8");
const SVG = HTML.slice(HTML.indexOf("<svg"), HTML.lastIndexOf("</svg>") + 6);
const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

interface El { tag: string; attrs: Record<string, string> }
interface Run { text: string; stack: El[] }

/** A tiny tokenizer for this one generated SVG: element stack + the text runs directly inside each element. */
function walk(svg: string): { elements: El[]; runs: Run[] } {
  const elements: El[] = [];
  const runs: Run[] = [];
  const stack: El[] = [];
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g;
  for (let m; (m = re.exec(svg)); ) {
    if (m[5] !== undefined) {
      const text = unescape(m[5]);
      if (text.trim() && stack.length) runs.push({ text, stack: [...stack] });
      continue;
    }
    const [, close, tag, attrText, selfClose] = m;
    if (close) { stack.pop(); continue; }
    const attrs: Record<string, string> = {};
    for (const a of attrText.matchAll(/([\w:-]+)="([^"]*)"/g)) attrs[a[1]] = unescape(a[2]);
    const el = { tag, attrs };
    elements.push(el);
    if (!selfClose) stack.push(el);
  }
  return { elements, runs };
}

const { elements, runs } = walk(SVG);
const refs = [...new Set(elements.flatMap((e) => (e.attrs["data-src"] ?? "").split(/\s+/).filter(Boolean)))];
const cls = (e: El) => (e.attrs.class ?? "").split(/\s+/);
const skipText = (r: Run) => r.stack.some((e) => ["style", "title", "desc", "defs"].includes(e.tag));

function resolve(ref: string): string | null {
  const hash = ref.indexOf("#"), tilde = ref.indexOf("~");
  const cut = [hash, tilde].filter((i) => i > 0).sort((a, b) => a - b)[0] ?? ref.length;
  const path = ref.slice(0, cut);
  let fd: number;
  try { fd = openSync(path, "r"); } catch { return `${path}: no such file or directory`; }
  let body: string;
  try {
    if (cut === ref.length) return null;
    if (fstatSync(fd).isDirectory()) return `${path}: is a directory, cannot hold ${ref.slice(cut)}`;
    body = readFileSync(fd, "utf8");
  } finally { closeSync(fd); }
  if (ref[cut] === "#") {
    const sym = ref.slice(cut + 1);
    return new RegExp(`\\b${sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(body) ? null : `${path}: symbol ${sym} not found`;
  }
  const lit = decodeURIComponent(ref.slice(cut + 1));
  return body.includes(lit) ? null : `${path}: literal ${JSON.stringify(lit)} not found`;
}

describe("docs/architecture.html — drawn from the code as built", () => {
  it("is an accessible figure (role img, title + desc first)", () => {
    expect(SVG).toMatch(/^<svg[^>]*role="img"[^>]*aria-labelledby="architecture-title architecture-desc"/);
    expect(SVG).toMatch(/^<svg[^>]*>\s*<title id="architecture-title">[^<]+<\/title>\s*<desc id="architecture-desc">[^<]+<\/desc>/);
  });

  it(`every data-src resolves against the repo (${refs.length} refs)`, () => {
    expect(refs.length).toBeGreaterThan(60);
    const bad = refs.map((r) => [r, resolve(r)]).filter(([, why]) => why);
    expect(bad).toEqual([]);
  });

  it("every box, arrow label and clock chip names its source", () => {
    const nodes = elements.filter((e) => e.attrs["data-node"]);
    const labels = elements.filter((e) => cls(e).includes("alabel"));
    const chips = elements.filter((e) => cls(e).includes("chipg"));
    expect(nodes.length).toBe(8);
    expect(labels.length).toBeGreaterThanOrEqual(9);
    expect(chips.length).toBe(2);
    expect([...nodes, ...labels, ...chips].filter((e) => !e.attrs["data-src"]).map((e) => e.attrs["data-node"] ?? e.attrs["data-label"])).toEqual([]);
    expect(elements.filter((e) => e.tag === "path" && cls(e).includes("arrow")).length).toBe(9);
  });

  it("every mono label (a path, function or literal) carries data-src", () => {
    const mono = runs.filter((r) => !skipText(r) && cls(r.stack[r.stack.length - 1]).includes("m") && !r.stack[r.stack.length - 1].attrs["data-legend"]);
    expect(mono.length).toBeGreaterThan(20);
    expect(mono.filter((r) => !r.stack[r.stack.length - 1].attrs["data-src"]).map((r) => r.text)).toEqual([]);
  });

  it("every printed number sits under a data-src (no invented figures)", () => {
    // bound at the run's own <tspan> or its <text>, never just by the box it sits in
    const own = (r: Run) => r.stack.filter((e) => e.tag === "text" || e.tag === "tspan" || cls(e).includes("alabel") || cls(e).includes("chipg"))
      .some((e) => e.attrs["data-src"]);
    const loose = runs.filter((r) => !skipText(r) && /\d/.test(r.text) && !own(r)).map((r) => r.text);
    expect(loose).toEqual([]);
  });

  it("the commit it was drawn from exists in this repo's history", () => {
    const commit = SVG.match(/data-commit="([0-9a-f]{7,40})"/)?.[1];
    expect(commit).toBeTruthy();
    if (!existsSync(".git")) return; // a source tarball has no history to check
    expect(() => execFileSync("git", ["cat-file", "-e", `${commit}^{commit}`], { stdio: "ignore" })).not.toThrow();
  });

  it("ships with its 2x PNG for the README", () => {
    expect(existsSync("docs/architecture.png")).toBe(true);
    const png = readFileSync("docs/architecture.png");
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(2 * Number(SVG.match(/viewBox="0 0 (\d+) /)![1])); // IHDR width = 2 × viewBox width
  });
});
