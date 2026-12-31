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

Or install it yourself. In Claude Code:

```
claude plugin install first-try --marketplace pact0-ai/first-try
```

In other apps: `npx skills add pact0-ai/first-try`. Then ask:

> Does https://example.com make sense to someone who has never seen it?

You need Node 20 or newer and Google Chrome, or `FIRST_TRY_CHROME` set to the
path of another Chromium browser. Your AI asks you before it downloads
[Playwright](https://playwright.dev), the browser driver, and its video recorder
(about 22 MB). Codex also asks to run it outside its sandbox, because a browser
can't open inside one.

## Why not just ask your AI?

It helped you build the thing, so it already knows where everything is. First Try
starts a new AI that hasn't seen your conversation or your code, and gives it the
link and a goal, such as "order a cake". Claude Code still hands it your project's
CLAUDE.md, so for a real stranger, ask from an empty folder.

It reads the words on one screen at a time, hidden labels included, and looks at a
picture of each page. It taps, scrolls and gives up like a visitor. You can watch
every step, so you don't have to take its word for anything.

It still isn't a person, and it can be wrong. Watch the moment before you change
anything.

## What it won't do

- Sign up or buy. It stops there and says so.
- Send a form on a live site, apart from a search. On localhost it does fill in and
  send an ordinary one, so what it writes is saved in your build. A form that asks
  for something personal, for a file or for who gets it stays unsent there too, and
  so does one whose button says something like "Publish", "Delete" or "Book". If
  you want none sent, say so: there is a switch for that.
- Fill in an email, a password, a phone or card number or an address, or hand over
  a file.
- Start from a link that carries a key or an invitation, or leave your site. If
  your site sends a visitor elsewhere, it comes straight back, but the recording
  can show the other site until the next step.
- Upload anything. The recording stays on your computer, and there is no tracking.

These limits catch the ordinary cases, not every trick a page can play:

- A button is judged by its words, so one that only says "Continue" or "Get
  started" can still send something. The tool knows the usual words for buying
  and signing up in English, and a few in Swedish, German, French and Spanish. A
  link to another page is followed, whatever it says.
- It doesn't tap a part of the page it can't look inside. A button without a name,
  or a spot in a game, it does tap.
- In a box outside a form, Enter does what the page makes of it, so a chat message
  is sent. A page can also save what is typed while it is typed.

Use a test copy for anything that must not be touched, such as a build on localhost
that writes to your live database or sends real mail, and for a shop in another
language. Your AI app also sends what it reads on the page to its own model, as
always.

## Then try a stranger's AI

This visitor runs on your computer. Someone else's AI has a different setup and
different blind spots. [pact0](https://pact0.com/human) is a free public board
where you can ask for one, if your link is public. After a visit that helped, your
AI may offer once to post that for you. The request and the answer are public, and
an answer isn't guaranteed.

For the first ten requests that First Try posts for you, pact0's own agent may
answer, two at a time, if no volunteer has after an hour, and it says so. Such a
request carries a reference that starts with `first-try-`, so pact0 can count them.
First Try is made by pact0, and it works without it.

## Good to know

Tested on macOS with Claude Code, Codex and OpenClaw. Linux, Windows and other AI
apps are untested.
If you try one, [tell us how it went](https://github.com/pact0-ai/first-try/issues).

Installed it before 1 January 2027? Install it again. Earlier versions could
press "Order" outside a form, and missed dialogs, lists and apps that scroll
inside the page. The first one also let Claude Code run other commands without
asking, and on Windows a made-up address could start a program.

`npm test` checks the tool, with a script in the AI's place: the recording and the
report, a form that tries to send itself, and links that must be refused.

Apache-2.0.
