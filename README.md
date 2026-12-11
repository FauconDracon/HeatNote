# heatnote

**A notepad with a memory.**

<p align="center"><a href="https://github.com/FauconDracon/HeatNote/raw/main/docs/heatnote-demo.mp4"><img src="docs/demo.gif" width="300" alt="A heatnote page: fresh lines in green, older ones cooling to orange and red, settled ones in plain white"></a></p>

<p align="center"><a href="https://github.com/FauconDracon/HeatNote/raw/main/docs/heatnote-demo.mp4"><b>▶ Watch the 28-second demo</b></a></p>

Most note apps treat everything you've ever written as equally finished. A thought from five minutes ago and one from three weeks ago look exactly the same, so the good ideas you meant to come back to quietly disappear into the pile.

heatnote gives every part of a note a temperature. What you just wrote is green. What you haven't touched in a while drifts through yellow and orange to red. When you've made up your mind about something, you set it in stone and it turns plain white. One glance at a page tells you what you're working on, what you've decided, and what you've forgotten.

There are no folders, tags or due dates. You type, and the page keeps track.

## How it works

- **Blocks.** Everything you type without a pause longer than 10 minutes is one block, and each block has one color. A pause starts a new block.
- **Heat.** A block's heat halves every day. It's green when it's fresh, yellow after a day, orange after a few days, and red after about a week.
- **Set in stone.** Select text, right-click and choose **Set in stone** (or press Cmd+Enter). Stone text turns the normal text color and stops aging. It means "this is settled."
- **Reheat.** Edit any text, stone included, and its whole block turns green again. Changing your mind is part of the record.

## Features

- **Library.** A sidebar lists your notes, most recently touched first. Each note's name has the color of its newest block that isn't stone, so neglected projects stand out. Right-click a note to rename it, set the whole note in stone, export it or delete it.
- **Move blocks.** Hover over text and a grip appears in the left margin. Drag it to move the whole block somewhere else. It keeps its color and age.
- **Export.** Save any note as Markdown (.md) or plain text (.txt).
- **Offline.** Everything lives in plain files on your computer. No account, no server.

## Install

Download the latest build for your system from [Releases](https://github.com/FauconDracon/HeatNote/releases).

**macOS:** open the .dmg and drag heatnote to Applications. heatnote isn't signed with an Apple Developer ID yet, so the first time you open it macOS will say it can't check the app. Go to **System Settings > Privacy & Security**, scroll down, and click **Open Anyway** next to heatnote. On older versions of macOS, you can instead right-click the app and choose **Open**. You only need to do this once.

**Windows:** run the installer. If SmartScreen warns about an unknown publisher, choose **More info > Run anyway**.

**Linux:** use the .AppImage, .deb or .rpm.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Cmd+N | New note |
| Cmd+S | Save now (notes also save as you type) |
| Cmd+\ | Show or hide the library |
| Cmd+Enter | Set the selection in stone |
| Cmd+Shift+E | Export the open note as Markdown |
| Cmd+Z / Cmd+Shift+Z | Undo / redo (block moves included) |

On Windows and Linux, use Ctrl instead of Cmd.

## Where your notes live

Each note is a file in `~/Documents/heatnote`, named `<note name>.heatnote`. It's a small JSON file with the note's text and, for each block, its length, when it was last edited and whether it's stone. Deleted notes go to the hidden `.trash` folder inside it; they aren't erased.

## Build from source

You need [Node.js](https://nodejs.org) 20 or later and [Rust](https://rustup.rs). On macOS you also need the Xcode Command Line Tools (`xcode-select --install`).

```sh
npm install
npm test               # run the tests
npm run tauri dev      # run the app with live reload
npm run tauri build    # build the app into src-tauri/target/release/bundle
```

An app you build yourself opens without the security warning.

heatnote is built with [Tauri 2](https://tauri.app) and [CodeMirror 6](https://codemirror.net).

## Roadmap

- **iCloud sync** between your Macs (and later iPhone and iPad).
- **Settings** for the pause that starts a new block and for how fast text cools.
- **Windows and Linux** polish. They build today but have had less testing than macOS.
- **A signed Mac app**, so it opens without the security step.

## Releasing

Pushing a tag like `v0.1.0` runs [the release workflow](.github/workflows/release.yml). It builds macOS (universal), Windows and Linux installers and attaches them to a draft release, which is then published by hand.

## License

[MIT](LICENSE)
