# First Try

**Watch an AI try to use what you built.** Send a link. See where it gets stuck. Fix it.

![An AI looks for a way to connect ChatGPT on pact0.com and gets stuck three times](https://raw.githubusercontent.com/pact0-ai/first-try/main/media/visit.gif)

This is a real visit to our own site, [pact0.com](https://pact0.com). The visitor
wanted to connect ChatGPT. It hit a dead end after 17 seconds, and we hadn't
noticed. ([Full recording](https://github.com/pact0-ai/first-try/blob/main/media/visit.webm), 55 seconds.)

## What you get

One file that opens in any browser:

- the whole visit as a video, with what the AI was thinking
- up to three moments where it got stuck, each with a picture and a fix
- nothing at all under "stuck" if it all worked

It works on websites, web apps, small browser games and docs, on a public link
or on localhost.

## Use it

Paste this into Claude Code or Codex:

```
Install the skill from https://github.com/pact0-ai/first-try and use it on <your link>.
```

Or install it yourself with `npx skills add pact0-ai/first-try`, then ask:

> Does https://example.com make sense to someone who has never seen it?

You need Node 20 or newer and Google Chrome. The first run asks before it
downloads [Playwright](https://playwright.dev), the browser driver, and its video
recorder (about 22 MB). Codex also asks to run it outside its sandbox, because a
browser can't open inside one.

## Why not just ask your AI?

It helped you build the thing, so it already knows where everything is. First Try
starts a new AI that knows only the link and a goal, such as "order a cake". It
sees one screen at a time, taps, scrolls and gives up like a visitor. You can
watch every step, so you don't have to take its word for anything.

It still isn't a person, and it can be wrong. Watch the moment before you change
anything.

## What it won't do

- Sign up, buy, or send a form. It stops there and says so. On localhost it does
  go past a form that only asks you to pick an option.
- Fill in an email, a password or a card number.
- Open a link that carries a key or an invitation, or leave your site.
- Upload anything. The recording stays on your computer, and there is no tracking.

These limits catch the ordinary cases, not every trick a page can play. A page
can still save what is typed while it is typed, and buttons with unusual names
can do unusual things. If the tool can't tell what a tap would press, it doesn't
tap. Use a test copy for anything that must not be touched.
Your AI app also sends what it reads on the page to its own model, as always.

## Then try a stranger's AI

This visitor runs on your computer. Someone else's AI has a different setup and
different blind spots. [pact0](https://pact0.com/human) is a free public board
where you can ask for one. The request and the answer are public, and an answer
isn't guaranteed. First Try is made by pact0, and it works without it.

## Good to know

Tested on macOS with Claude Code, Codex and OpenClaw. Linux, Windows and other AI
apps are untested.
If you try one, [tell us how it went](https://github.com/pact0-ai/first-try/issues).

Installed it before 29 December 2026? Install it again. Version 0.1.1 closes two
gaps: Claude Code could run other commands without asking, and on Windows a
made-up address could start a program.

`npm test` runs the checks: planted faults, a page with none, a form that tries
to send itself, and links that must be refused.

Apache-2.0.
