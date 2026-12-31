// One file you can open, keep or send. The recording is inside it.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const data = (file, type) => (existsSync(file) ? `data:${type};base64,${readFileSync(file).toString("base64")}` : "");

const STYLE = `
:root{color-scheme:light dark;--bg:#fbfaf7;--fg:#1c1b18;--soft:#6a675f;--line:#dedbd2;--card:#fff;--mark:#c2371f}
@media(prefers-color-scheme:dark){:root{--bg:#151412;--fg:#f0eee8;--soft:#a5a198;--line:#35332e;--card:#1e1c19;--mark:#ff7a5c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:17px/1.5 ui-sans-serif,system-ui,sans-serif}
main{max-width:860px;margin:0 auto;padding:40px 20px 80px}h1{font-size:clamp(28px,5vw,44px);line-height:1.1;margin:0 0 12px;letter-spacing:-.02em;text-wrap:balance}
h2{font-size:22px;margin:48px 0 16px}p{margin:0 0 10px;max-width:65ch}.soft{color:var(--soft)}video{width:100%;max-height:76vh;border:1px solid var(--line);border-radius:10px;background:#000;display:block;margin:24px 0 0}
#now{min-height:3em;margin:12px 0 4px;font-size:19px;line-height:1.4}#now.t{font-style:italic}#now.s{color:var(--mark)}label{display:inline-flex;gap:8px;align-items:center;min-height:32px}
article{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:20px;margin:0 0 16px}article h3{margin:0 0 12px;font-size:19px;line-height:1.35}
article img{width:100%;border:1px solid var(--line);border-radius:6px;margin:12px 0 4px}dl{margin:0;display:grid;grid-template-columns:max-content 1fr;gap:6px 16px}dt{color:var(--soft)}dd{margin:0}
button{font:inherit;font-variant-numeric:tabular-nums;color:var(--mark);background:none;border:0;padding:4px 0;margin:0 10px 0 0;text-decoration:underline;text-underline-offset:3px;cursor:pointer}a{color:inherit;text-underline-offset:3px}button:focus-visible,a:focus-visible{outline:2px solid var(--mark);outline-offset:3px}
ol{list-style:none;padding:0;margin:0}li{padding:6px 0;border-top:1px solid var(--line);display:flex;align-items:baseline}li.t{font-style:italic}
@media(max-width:520px){dl{grid-template-columns:1fr;gap:0}dd{margin-bottom:10px}}`;

const PLAYER = `const steps=STEPS,v=document.querySelector("video"),now=document.getElementById("now"),fast=document.getElementById("fast");
const tick=()=>{const t=v.currentTime,s=steps.filter(x=>x[0]<=t+.2).pop()||steps[0];now.textContent=s[1];now.className=s[2];
const busy=steps.some(x=>t>=x[0]-.6&&t<=x[0]+(x[2]?3.5:2.2));const r=fast.checked&&!busy?8:1;if(v.playbackRate!==r)v.playbackRate=r;if(!v.paused)requestAnimationFrame(tick)};
v.addEventListener("play",tick);v.addEventListener("seeked",tick);tick();
document.addEventListener("click",e=>{const b=e.target.closest("[data-at]");if(!b)return;v.currentTime=Math.max(0,Number(b.dataset.at)-1);v.scrollIntoView({block:"center"});v.play()})`;

export function buildReport(dir, visit) {
  const host = new URL(visit.link).hostname;
  // A browser that closed too early leaves no recording. Everything else is still worth reading.
  const film = data(join(dir, "visit.webm"), "video/webm");
  const at = (s) => (film ? `<button type="button" data-at="${Number(s)}" aria-label="Play from ${clock(s)}">${clock(s)}</button>` : `<span class="soft">${clock(s)}</span>&nbsp; `);
  // A page that froze has no picture.
  const picture = (m) => { const png = data(join(dir, `stuck-${m.n}.png`), "image/png"); return png && `<img alt="The page at ${clock(m.at)}" src="${png}">`; };
  const stuck = visit.stuck.map((m) => `<article><h3>${at(m.at)}${esc(m.happened)}</h3><dl><dt>Expected</dt><dd>${esc(m.expected)}</dd>${m.fix ? `<dt>Fix</dt><dd>${esc(m.fix)}</dd>` : ""}</dl>${picture(m)}</article>`).join("");
  const steps = visit.steps.map((s) => `<li${s.thought ? ' class="t"' : ""}>${at(s.at)}<span>${esc(s.what)}${s.held ? ` <span class="soft">${esc(s.held)}</span>` : ""}</span></li>`).join("");
  const count = visit.stuck.length;
  const headline = count === 0 ? (visit.ending?.gotThere ? `An AI tried ${host} and didn't get stuck` : `An AI tried ${host}`) : `An AI tried ${host} and got stuck ${count === 1 ? "once" : count === 2 ? "twice" : "three times"}`;
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(headline)}</title><style>${STYLE}</style><main>
<h1>${esc(headline)}</h1>
<p>${visit.ending?.gotThere ? "It got there." : visit.ending?.held ? `It stopped on purpose. ${esc(visit.ending.held)}` : "It gave up."} ${esc(visit.ending?.why)}</p>
<p class="soft">Goal: ${esc(visit.goal)}</p>
${film ? `<video controls playsinline preload="metadata" src="${film}"></video>
<p id="now"></p>
<p><label><input type="checkbox" id="fast" checked>Speed through the pauses while the AI thinks</label></p>` : ""}
<p class="soft">${film ? "The whole visit, nothing cut out." : "The recording is missing, because the browser closed before it was saved."} ${visit.phone ? "A phone-sized window on a computer, not a real phone." : "A laptop-sized window."} ${esc(visit.startedAt.slice(0, 16).replace("T", " "))} UTC.</p>
${count ? `<h2>Where it got stuck</h2>${stuck}` : ""}
<h2>Everything it did</h2><ol>${steps}</ol>
<h2>What this is</h2>
<p>An AI visited in a clean browser, as a first-time visitor. It isn't a person, and it can be wrong. Watch the moment before you change anything.</p>
<p>It is made to stop before it signs up or buys, and it judges a button by its words. On a live site it sends no form apart from a search. On localhost it may send an ordinary one, unless it was told not to, and then that build keeps what it wrote.</p>
<p>Made with <a href="https://github.com/pact0-ai/first-try">First Try</a>, a free tool that runs on your own computer. It uploads nothing: this file goes only where someone sends it.</p>
</main>${film ? `<script>${PLAYER.replace("STEPS", () => JSON.stringify(visit.steps.map((x) => [x.at, x.what, x.stuck ? "s" : x.thought ? "t" : ""])).replace(/</g, "\\u003c"))}</script>` : ""}</html>`;
  const file = join(dir, "report.html");
  writeFileSync(file, html);
  return file;
}
