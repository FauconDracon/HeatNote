# heatnote

A single-window note app where text cools from green to red as it ages.

- Typing with no pause longer than 10 minutes forms one **block**. Each block has one color.
- A block's heat halves every day: fresh text is green, a few days old is orange, a week old is red.
- Select text, right-click, and choose **Set in stone** (or press Cmd+Enter). Stone text shows in the default color and stops aging.
- Editing text (including stone text) heats its whole block back up.
- The note autosaves to `~/Library/Application Support/com.fauconsystems.heatnote/heatnote.json`.

## Run it on macOS

You need Node 20+ and Rust (https://rustup.rs). Then:

```sh
npm install
npm run tauri dev      # run the app with live reload
npm run tauri build    # build heatnote.app into src-tauri/target/release/bundle
```

`npm run dev` alone opens the editor in a browser at http://localhost:1420 (notes save to the browser's localStorage).

## Tests

```sh
npm test
```

## Layout

- `src/spans.ts`: the block model (sessions, heat, stone). Pure and unit tested.
- `src/heat-extension.ts`: CodeMirror extension that tracks blocks and paints colors.
- `src/storage.ts`: load and save the note file.
- `src-tauri/`: the native shell.

## Roadmap

1. Heat editor prototype (this)
2. Drag a block to move it
3. Yjs storage and iCloud Drive sync
4. Settings for block gap and half-life, signed builds, Windows
