# Using Gemini (or another API) instead of Ollama

This branch replaces the local Ollama model with any OpenAI-compatible chat API.
Gemini is the default.

## Quick start

1. Get a Gemini API key: https://aistudio.google.com/apikey
2. Load the extension: `chrome://extensions` -> Developer mode -> Load unpacked -> pick this folder.
   After pulling new code, press the reload button on the extension card.
3. Open the side panel. The gear button in the header opens the model settings
   (it opens by itself while no key is set).
4. Pick **Google Gemini**, paste your key, press **Save & test**. You should see `Connected`.

No Ollama, no CORS setup, no model downloads.

## Other providers

| Provider | Base URL |
|---|---|
| Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` |
| OpenAI | `https://api.openai.com/v1` |
| Groq | `https://api.groq.com/openai/v1` |
| OpenRouter | `https://openrouter.ai/api/v1` |
| Custom | any server exposing `/chat/completions` (local servers need no key) |

Choosing a provider pre-fills a suggested model. Model names change over time: if you get a
"model not found" error, type a current model name in the Model field.

## How it works

The original code talks to Ollama (`POST /api/chat`, `GET /api/tags`). `llm.js` intercepts
only those two requests and answers them from the configured API, so `background.js`,
`autoapply.js`, `autoapply-ui.js` and `sidepanel.js` are unchanged and upstream changes still merge cleanly.

- `llm.js` is loaded by `sidepanel.html` and, for the service worker, by `background-loader.js`
  (`importScripts('llm.js', 'background.js')`).
- Structured answers (Auto Apply form questions) use `response_format: json_schema`. If a provider
  rejects it, the call is retried once in plain JSON mode with the schema in the prompt.
- HTTP 429 and 5xx responses are retried with backoff.

## Privacy

- Your API key is stored in `chrome.storage.local` in this browser only. Never commit it.
- Unlike the Ollama setup, your resume/profile text and each form question are now sent to the
  provider you choose. Check that provider's data-use terms (free tiers may allow training on inputs).
- Automation itself (browser control, saved answers, history, leads) still runs only in your browser.

## Troubleshooting

| Problem | Fix |
|---|---|
| `No API key set` | Open the gear button and save a key |
| `... API 400/401/403` | Wrong key, or the key's project has no access to that model |
| `... API 404` | Model name is wrong or retired: change it in the Model field |
| `... API 429` | Rate limit (common on free tiers). It retries; lower the number of applications per run if it persists |
| Messages still say "Ollama not reachable: ..." | Cosmetic: the text after the colon is the real error from your provider |
