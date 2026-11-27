# ⚡ X Quick Reply

[English](README.md) | [简体中文](README.zh-CN.md)

A lightweight **Chrome Extension (Manifest V3)** for **X (Twitter)** creators to reply to high-volume comments in a single click — with customizable presets, randomized anti-spam variants, and dual popup modes.

## ✨ Features

- **Unlimited Custom Presets**: Add, edit, delete, and reorder as many quick-reply options as you want (5, 8, 15, or more) with live sync — no page refresh required.
- **One-Click Auto-Send**: Click any preset pill to fill X's reply box and send immediately, or toggle **Auto-Send OFF** to insert the text for manual editing first.
- **Dual Trigger Modes**:
  - **Focus Mode (Default)**: Stays hidden while you browse comments; pops up the moment you click into a reply box, and hides cleanly when you click away, press `Esc`, or finish sending.
  - **Auto-Popup Mode**: Automatically appears whenever a reply box is visible on a post or reply dialog for rapid-fire replying.
- **Anti-Spam Random Variants**: Put multiple lines in a single preset's reply content — each click randomly picks one variation to help avoid repetitive-reply rate limits on X.
- **Theme-Aware Floating Overlay**: Isolated in Shadow DOM (`position: fixed`), automatically adapts to X's Light, Dim, and Lights Out themes without being clipped or overlapped by X's toolbar.
- **Local Privacy & Backup**: All presets are stored locally via `chrome.storage.local` with zero external tracking or servers. Supports one-click JSON export and import.

## 📦 Installation (Load Unpacked)

1. Clone or download this repository:
   ```bash
   git clone https://github.com/skyblueman613-crypto/x-quick-reply.git
   ```
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** (toggle in the top-right corner).
4. Click **Load unpacked** and select the cloned `x-quick-reply` folder.
5. Open or refresh [x.com](https://x.com) and click any reply box to start using it!

## 🛠️ Usage

- **Manage Presets**: Click the extension icon in Chrome's toolbar (or click **⚙️ 管理** on the floating bar) to add, edit, reorder, or delete presets.
- **Multi-Line Random Variants**: Enter one reply per line in the content box of a preset; clicking that preset will randomly pick one line.
- **Switch Modes Anytime**: Toggle between **Focus Mode** / **Auto-Popup** and **Auto-Send ON** / **OFF** directly from the floating bar or the extension popup.

## 📁 Project Structure

```text
x-quick-reply/
├── manifest.json     # Chrome Extension Manifest V3 configuration
├── defaults.js       # Default starter presets & storage helpers
├── background.js     # Service worker (initial setup & options page trigger)
├── content.js        # X.com floating overlay, Draft.js text injection & auto-send
├── popup.html        # Preset manager UI
├── popup.css         # Light/dark adaptive styles for popup/options
├── popup.js          # Preset CRUD, mode toggles & JSON backup/restore
└── icons/            # Extension icons (16px, 48px, 128px)
```

## 🔒 Privacy

This extension only requests the `storage` permission and runs exclusively on `https://x.com/*` and `https://twitter.com/*`. No user data is collected or transmitted anywhere.

## 📄 License

[MIT](LICENSE)
