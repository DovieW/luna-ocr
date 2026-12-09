<p align="center">
  <img src="assets/luna-ocr-logo.png" alt="luna-ocr logo" width="180">
</p>

<h1 align="center">luna-ocr</h1>

Fast screen-region OCR for Linux using eight cloud vision models. A Flameshot selection becomes English clipboard text, with non-English text translated automatically; regions without readable text become a short visual description; blank regions leave the clipboard untouched.

Ask Luna captures a region, then opens a conversation dialog. It displays each message in a bubble with a copy button and accepts follow-up questions about the same region. Answers are automatically copied by default. Change this in Settings. OpenAI sessions send the region once and continue by conversation ID. Luna OCR deletes the OpenAI conversation and its items on normal close. Other providers receive up to five recent turns and the same region on each request.

## Models

OpenAI GPT-6 Luna Fast with reasoning disabled (default), GPT-5.4 Nano, GPT-5 Nano, Cerebras Gemma 4 31B, Baseten GLM-5.2 Fast and Inkling Small, Groq Qwen 3.6 27B, and Together Qwen 3.5 9B.

## Install

Download `luna-ocr-linux-x64` and its checksum from the latest GitHub release, verify it, and place it on `PATH`. Runtime dependencies are Flameshot, `wl-clipboard`, `libnotify-bin`, `systemd-creds`, and optionally ImageMagick. Flameshot runs with `--accept-on-select`, so releasing the mouse immediately submits the region without opening its annotation editor.

```bash
luna-ocr credentials set openai
luna-ocr capture
luna-ocr ask
luna-ocr ask "Explain this error"
luna-ocr settings
luna-ocr model set groq-qwen
luna-ocr compare screenshot.png
luna-ocr usage
luna-ocr history clear
```

Run `luna-ocr settings` in a desktop session to choose the default provider and model, and set the reasoning and service tier options available for that model. The settings and Ask Luna windows need PyQt6 for the system Python (`python3-pyqt6` on Kubuntu). Settings are saved per model and apply to capture, extract, Ask Luna, and comparisons. The CLI's `--model <alias>` override uses the settings saved for that alias. Config writes use `flock` from `util-linux`.

Enable **Allow web search in Ask Luna** in Settings for GPT-6 Luna or GPT-5.4 Nano to let OpenAI search when a question calls for it. Search is off by default. When OpenAI returns citations, the dialog displays clickable source links with the answer.

The credential command reads directly from the current terminal and waits without expiring. Paste only the provider's API key at the hidden-input prompt, then press Enter.

API keys are accepted through provider environment variables for portable use. On a systemd desktop, `credentials set` stores user-scoped encrypted credentials under `~/.config/credstore.encrypted`; plaintext is never written by luna-ocr.

`luna-ocr usage` displays calls, tokens, average latency, and estimated model-token costs per model. The append-only ledger under `$XDG_STATE_HOME/luna-ocr/usage.jsonl` contains metrics only—never screenshots or extracted content. Use `--json` for machine-readable totals.

Visual-assistant continuity is limited to five responses in `$XDG_STATE_HOME/luna-ocr/assistant-history.json`, stored with private permissions. `luna-ocr history` shows it and `luna-ocr history clear` removes it.

## Privacy

The selected image is sent to the configured cloud provider. Screenshots and model output are not retained locally by luna-ocr. Check each provider's data policy before processing sensitive material.

## Development

```bash
npm install
npm test
npm run check
npm run build
```
