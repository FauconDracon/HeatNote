# heatnote

A hyperminimal notepad where your writing cools from green to red as it ages, so you can see at a glance which ideas you're working on and which ones you've forgotten.

- **Blocks.** Everything you type without a pause longer than 10 minutes is one block, and each block has one color.
- **Heat.** A block's heat halves every day: fresh text is green, a few days old is orange, a week old is red.
- **Set in stone.** Select text, right-click and choose **Set in stone** (or press Cmd+Enter). Stone text shows in the normal text color and stops aging. Editing any text, stone included, heats its block back up.
- **Move blocks.** Hover over text and a grip appears in the left margin. Drag it to move the whole block. It keeps its color and age.
- **Library.** A sidebar lists your notes, most recently touched first. Each note's name has the color of its newest block that isn't stone. Right-click a note to rename it, set the whole note in stone, export it or delete it.
- **Export.** Save any note as Markdown (.md) or plain text (.txt).
- **Offline.** Everything lives in files on your computer. No account, no server.

## Install

Download the latest build for your system from [Releases](https://github.com/FauconDracon/HeatNote/releases).

**macOS:** open the .dmg and drag heatnote to Applications. The app isn't signed with an Apple Developer ID yet, so the first time you open it macOS will say it can't check the app. Go to **System Settings > Privacy & Security**, scroll down, and click **Open Anyway** next to heatnote. On older versions of macOS, you can instead right-click the app and choose **Open**. You only need to do this once.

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
| Cmd+Z / Cmd+Shift+Z | Undo / redo (including block moves) |

On Windows and Linux, use Ctrl instead of Cmd.

## Where your notes are

Each note is a file in `~/Documents/heatnote`, named `<note name>.heatnote`. It's a small JSON file holding the note's text plus, for each block, its length, when it was last edited and whether it's stone. Deleted notes are moved to the hidden `.trash` folder inside it, not erased.

## Build from source

You need [Node.js](https://nodejs.org) 20 or later and [Rust](https://rustup.rs). On macOS you also need the Xcode Command Line Tools (`xcode-select --install`).

```sh
npm install
npm test               # run the tests
npm run tauri dev      # run the app with live reload
npm run tauri build    # build the app into src-tauri/target/release/bundle
```

An app you build yourself opens without the security warning.

Built with [Tauri 2](https://tauri.app) and [CodeMirror 6](https://codemirror.net).

## Releases

Pushing a tag like `v0.1.0` runs the GitHub Actions workflow in `.github/workflows/release.yml`. It builds macOS (universal), Windows and Linux installers and attaches them to a draft release, which is then published by hand.

## License

[MIT](LICENSE)
