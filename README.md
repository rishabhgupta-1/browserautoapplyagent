# Browser Auto Apply Agent

AI browser agent Chrome extension with cloud LLM support. Use Gemini, OpenRouter, or another OpenAI-compatible API with your own key, while browser automation continues to run locally in Chrome. Ollama remains available as an optional local provider.

## Features

- Chat interface with plan-and-confirm workflow
- Autonomous browser actions (click, type, navigate, scroll)
- Accessibility tree analysis
- Visual indicators when agent is active (orange glow border)
- PDF/text file upload and analysis
- Loop detection to prevent getting stuck
- Auto tab creation when no webpage is open
- Multiple LLM providers: Gemini, OpenRouter, OpenAI-compatible APIs, and optional Ollama
- **Auto Apply** for LinkedIn Easy Apply, Indeed "Easily apply" and Naukri jobs (the selected LLM answers form questions)

## Quick start

1. Clone this repository: git clone https://github.com/rishabhgupta-1/browserautoapplyagent.git
2. Open chrome://extensions, enable Developer mode, choose Load unpacked, and select this folder.
3. Open a webpage, click the extension icon, and open LLM Settings in the side panel.
4. Choose a provider, enter its model ID and API key (for OpenRouter or another compatible API, enter the base URL too), then click Save settings.
5. Click Test connection. You do not need to install or run a local model when using a cloud provider.

### Providers

- **Google Gemini** – uses the Gemini API directly. Add a Gemini API key and a model ID available to that key.
- **OpenRouter / OpenAI-compatible** – defaults to https://openrouter.ai/api/v1. Enter a model ID supported by your chosen provider. For another compatible service, replace the base URL and provide its key if required.
- **Ollama (optional)** – keeps the original local setup for users who prefer local inference.

The extension calls cloud providers directly from the browser extension; there is no app-owned proxy server. API usage is billed by the provider according to your account and model. Your API key is stored in this browser profile using chrome.storage.local, which is local extension storage and is not an encrypted secrets vault. Do not use this setup on a shared or untrusted browser profile. When cloud inference is enabled, the selected provider receives the relevant prompt content, including resume text and job details used by Auto Apply.

## Requirements

- Chrome, Edge, Brave or another Chromium browser (Manifest V3 + Side Panel support)
- An API key and model access for your selected cloud provider, or Ollama if you prefer local inference

## Detailed setup

### Optional: install Ollama

Download from [ollama.com](https://ollama.com) or:

**macOS:**
```bash
brew install ollama
brew services start ollama
```

**Linux:**
```bash
curl -fsSL https://ollama.com/install.sh | sh
sudo systemctl start ollama
```

**Windows:**
Download the installer from [ollama.com/download](https://ollama.com/download/windows). Ollama runs in the system tray automatically.

Check it is running:
```bash
curl http://localhost:11434/api/tags
```

### Pull a local model

```bash
# Default (good for Auto Apply and simple browsing):
ollama pull qwen2.5:7b-instruct

# Better for multi-step browsing tasks:
ollama pull qwen2.5:14b

# Alternative:
ollama pull llama3.1:8b
```

With Ollama selected, you can enter or choose a model ID in LLM Settings.

### Configure Ollama CORS

Ollama rejects requests from browser extensions unless `OLLAMA_ORIGINS` allows them.
(`chrome-extension://*` is enough; `*` also works.)

**Windows (PowerShell):**
```powershell
[System.Environment]::SetEnvironmentVariable("OLLAMA_ORIGINS", "chrome-extension://*", "User")
# Quit Ollama from the system tray and start it again
```

**macOS (app):**
```bash
launchctl setenv OLLAMA_ORIGINS "chrome-extension://*"
# Quit and reopen the Ollama app
```

**macOS (Homebrew service):**
```bash
launchctl setenv OLLAMA_ORIGINS "chrome-extension://*"
brew services restart ollama
```

**Linux (systemd):**
```bash
sudo systemctl edit ollama
# Add:
# [Service]
# Environment="OLLAMA_ORIGINS=chrome-extension://*"
sudo systemctl daemon-reload
sudo systemctl restart ollama
```

### 4. Load the extension

1. Open `chrome://extensions` (Edge: `edge://extensions`)
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select this repository's folder (the one with `manifest.json`)
5. Pin the extension, then click its icon on any webpage to open the side panel

After pulling new code (`git pull`), press the **reload** ↻ button on the extension card.

### 5. Set up your profile

The first time you open the side panel it shows a **profile setup** screen instead of the tabs.
Upload your resume first, then fill in name, email, city, current title and company, date of
birth, total years of experience, highest education, last drawn and expected CTC, and the minimum
years in any skill (LinkedIn / GitHub / portfolio URLs are optional).
When you upload (or paste) the resume, the panel fills in whatever it can find in it – name, email,
phone, city, current title and company, education, links, and total years of experience (the figure
the resume states, otherwise the job dates added up, internships left out). Email, phone and links
are read directly; the remaining profile details are extracted by the selected LLM provider.
Auto-filled boxes are marked orange so you can check them, and anything you typed is never replaced. Press **Get started**: the
usual panel opens with those details in **Auto Apply → Profile**, where you add the rest (phone…). The profile is saved in this browser only
(`chrome.storage`). Edit it any time in **Auto Apply → Profile**; **Start over as a new user** at the
bottom of that section clears it and brings the setup screen back.

## Usage

1. Open any webpage (or the agent will create one for you)
2. Click the extension icon to open the side panel
3. Click **Connect to current tab**
4. Type what you want the agent to do
5. Review the proposed plan
6. Click **Approve & Run** to execute

### Example prompts

- "Search for developer jobs on LinkedIn"
- "Summarize this page for me"
- "Fill out the form on this page"
- "Go to google.com and search for AI news"

### Attach files

Click the paperclip icon to attach PDFs or text files. The agent will extract and analyze the content.

## Auto Apply (LinkedIn + Indeed + Naukri)

The **Auto Apply** tab automates supported quick-apply flows in your local browser. The selected LLM provider answers application questions when your saved answers and profile rules are not enough. Supported sites are LinkedIn **Easy Apply**, Indeed **Easily apply** and **Naukri** Apply. Pick one site, LinkedIn + Indeed, or all three next to
the Start button.

How it works: deterministic page helpers (`linkedin-dom.js`, `indeed-dom.js`) drive each site —
search, job cards, the apply form, Next/Continue/Submit. The selected LLM is only asked to answer form
questions your profile doesn't cover, one question at a time, using provider JSON output so the
answer is always one of the form's real options. Every answer is cached in **Saved answers** and
reused on both sites, so the model is needed less and less over time.

Answer priority: your saved/edited answers → profile rules (name, phone, CTC, notice period,
sponsorship, years of experience…) → selected LLM (reads the relevant profile and resume context).
Your profile is the one entered in the setup screen (editable under **Profile**).

1. Be logged in to LinkedIn / Indeed / Naukri in this Chrome profile.
2. Open the side panel → **Auto Apply**.
3. Check **Profile** (filled in during setup).
4. Set **Job search**: titles one per line, country, date posted, work type, and **Cities**.
   Type a city and press **+** (or Enter); "Remote, Noida, Gurugram" adds three at once, ✕ removes
   one. The bot searches **city by city**: every keyword in the first city (e.g. Remote), then
   every keyword in the next city, and so on – on each site. No cities = the whole country.
5. Pick a **Mode**:
   - *Dry run* – fills every form up to Submit, then discards. Do this first.
   - *Ask me before each submit* – shows the answers, you click Submit / Skip.
   - *Fully automatic* – submits on its own.
6. Pick the site(s) and press **Start applying**. Keep the panel open and the Chrome window
   visible (not minimized) – Chrome freezes timers in hidden tabs. Stop any time from the panel
   or the on-page "Stop Agent" button.
7. Stay within the **safe limits** (tested by the author): **LinkedIn 25 applications per run** – one
   run in the morning, one in the evening – and **Indeed and Naukri 100 a day** each. You can set
   higher numbers in Run settings, but the panel warns you first: sites may restrict accounts that
   apply too much.

Review **Saved answers** after a dry run and fix anything wrong – fixes are used from then on.
**History** lists every job (with its site) and the reason when it was skipped.

### Suggested jobs first (LinkedIn)

**Start with suggested jobs** (Run settings, off by default) works through LinkedIn's "Top job picks
for you" before your searches, up to 10 pages, then moves on to the searches if your limit isn't
reached. LinkedIn chooses these jobs, so keywords, cities, date posted and experience level don't
apply to them; **Skip titles** and **Skip companies** still do, and the AI job-fit filter is worth
turning on. This page still uses LinkedIn's classic layout, which `linkedin-dom.js` handles separately.

### Leads for cold outreach (LinkedIn)

With **also scan company-site jobs** on (Run settings, on by default), a LinkedIn run searches all
jobs instead of Easy Apply only. Your limit still counts applications, so a run of 20 keeps going
until 20 are done. Every job it opens is also read for contacts; company-site jobs are only read,
never applied to, and the Apply link is never followed.

- **Hiring team**: people under "Meet the hiring team" (name, headline, LinkedIn URL). Alumni and
  connections LinkedIn lists in the same block are left out. Many jobs have no hiring team.
- **Emails**: addresses in the job post, including "jane [at] acme [dot] com". Mailboxes such as
  no-reply@ and privacy@ are ignored.

At the end the log gives the funnel, e.g. `50 scanned · 20 applied · 22 Easy Apply · 28 company site ·
31 with hiring team · 4 with email`. Contacts stay in **Leads** across runs (up to 2,000 jobs). **Export
CSV** gives one row per person or email. The extension never sends anything and does not talk to
Apollo: import the CSV there, where the LinkedIn URL finds the person's work email.

Reading more jobs means more page views. **Company-site jobs to scan per run** (default 75) caps that;
past it, company-site jobs are left unopened and Easy Apply jobs carry on. Leads are collected in dry runs too.

Site notes:
- LinkedIn applies inside a modal on the results page. Location uses LinkedIn's `geoId`.
- Indeed opens each application in its own `smartapply.indeed.com` tab and closes it afterwards.
  The country picks the Indeed domain (India → in.indeed.com); "Indeed city" narrows it.
  Smartapply pages contain hidden honeypot "Continue" buttons (`hp-continue-button-N`); the bot
  only clicks the visible real one.
- Indeed now often shows an **"I'm not a robot" checkbox** on the review page; Submit stays
  disabled until a person ticks it. The bot never touches it: it brings the tab to the front,
  beeps, and waits up to 3 minutes for you to tick it, then submits by itself.
- Optional "update your Indeed resume" steps (Review education, Add work experience) are skipped
  with their Skip button – "Save and continue" is blocked there when Indeed thinks details are missing.
- Indeed has no worldwide site: with Location "Worldwide", Indeed uses your Profile country
  (India -> in.indeed.com).
- Work-authorization questions about another country ("authorized to work in the United States?")
  are answered No / needs sponsorship. Gender, ethnicity, veteran and disability questions are never
  answered by the AI: "prefer not to say" if offered, otherwise your Profile, otherwise the job is skipped.
- Indeed ignores script clicks (`element.click()`) on Continue/Submit, so on Indeed the bot clicks
  with real mouse events through `chrome.debugger` (the same mechanism Playwright/Puppeteer use).
  While it does, the browser shows a "started debugging this browser" bar – that is expected.
  The debugger also auto-accepts Indeed's "Leave site?" prompt when an apply tab is closed.

Experience answers:
- **Minimum years in any skill** (slider in setup and Profile, default **3**): questions like
  "How many years of experience do you have in Python / React / AWS?" are answered with at least
  this number. No per-skill list is needed. "Do you have experience with X?" is answered **Yes**
  (unless it asks for more years than you have).

Cities per site:
- LinkedIn: each city is turned into LinkedIn's location id automatically (cached). "Remote"
  searches "<keyword> remote" in your country – LinkedIn's new search ignores the remote URL filter.
- Indeed: the city goes into the location box; "Remote" also sets Indeed's remote filter.
- Naukri: `naukri.com/<keyword>-jobs-in-<city>`; "Remote" uses Naukri's work-from-home filter.
  Further result pages are opened by clicking Next in the page (Naukri's page-2 link drops filters).

Answer safety:
- Personal data (date of birth, URLs, phone, email, ID numbers) is only ever taken from your
  Profile – the AI is not allowed to guess it. If a form requires one you haven't filled in, that
  job is skipped and the log says which field to add.
- Number dropdowns ("14 - 15 LPA", "3 years") are picked by arithmetic, not by the AI.

Naukri notes:
- Naukri has **no review/Submit step**: pressing Apply either applies immediately or opens a
  recruiter chatbot on the right, and answering its last question submits. So on Naukri:
  - *Dry run* only checks that the job has a Naukri Apply button (not "Apply on company site") –
    it never presses Apply.
  - *Ask me before each submit* asks before pressing **Apply**; the chatbot questions are then
    answered automatically (profile → saved answers → selected LLM), and each answer is logged.
  - If the bot can't answer a chatbot question it leaves the chat unfinished and closes the tab –
    nothing is submitted.
- Each job opens in its own tab (Naukri's job pages), which is closed afterwards.
- Jobs that only "Apply on company site" are skipped. Naukri has a daily apply limit; the run
  stops when Naukri says it's reached.
- Search uses `naukri.com/<keyword>-jobs-in-<city>` with your total experience, date posted
  (1/7/30 days) and work type (office / remote / hybrid).
- A successful apply opens Naukri's "Apply Confirmation" page (`/myapply/saveApply`); that is
  what the bot counts as applied.

General notes:
- Jobs whose forms it can't complete are discarded and logged, never half-submitted.
- It never solves CAPTCHAs or verifications – it pauses up to 3 minutes for you to do it.
- Automating LinkedIn/Indeed may violate their terms and accounts can be restricted.
  Keep the default delays and a sensible number of applications per day.
- Sites change their UI often. Selectors were verified against the October 2026 UIs.

## Model selection

Choose a model ID supported by your provider. For Gemini, use a model available to your API key. For OpenRouter, use the provider's full model slug (for example, provider/model). For another OpenAI-compatible endpoint, use that service's model identifier. Model availability, speed, context limits and pricing vary by provider.

Ollama users can continue using local models such as Qwen or Llama; model suggestions are populated when Ollama is reachable.

## Architecture

- llm-client.js - shared provider client for Gemini, OpenAI-compatible APIs and Ollama
- background.js - Service worker: LLM requests, agent loop, tab management
- sidepanel.html/js - Chat UI, provider settings and plan approval workflow
- accessibility-tree.js - DOM analysis
- visual-indicator.js - Orange glow border when agent is active
- register-tab.js - Content script that registers tabs with the background
- pdf-extract.js - PDF text extraction using pdf.js
- linkedin-dom.js - LinkedIn page helpers (job cards, Easy Apply modal, form reading/filling)
- indeed-dom.js - Indeed page helpers (search results, smartapply form steps)
- naukri-dom.js - Naukri page helpers (search results, job page Apply, recruiter chatbot)
- autoapply.js - Auto Apply orchestrator + answer engine (uses the shared LLM client)
- autoapply-ui.js - Auto Apply settings, log, saved answers and history UI

## Limitations

- Local models (7-14B) struggle with complex multi-step tasks
- Cannot interact with browser-internal pages (chrome://)
- Some websites block automated interactions
- No screenshot/vision support (text-only accessibility tree)

## Troubleshooting

| Problem | Fix |
|---------|-----|
| "LLM request failed" | Check the selected provider, model ID, API key, endpoint and account quota. For Ollama, start its local service and check its /api/tags endpoint. |
| Requests fail with **403** | `OLLAMA_ORIGINS` is not set or Ollama wasn't restarted after setting it (step 3) |
| Ollama model list is empty | Pull a model: ollama pull qwen2.5:7b-instruct, or type its name manually |
| Side panel doesn't open | Use a normal `http(s)` page, not `chrome://` or the Web Store |
| Auto Apply stalls | Keep the Chrome window visible (not minimized) and the panel open; check the log in the panel |
| "started debugging this browser" bar | Expected on Indeed – real mouse clicks are sent via `chrome.debugger` |
| Changes to the code don't show up | Reload the extension in `chrome://extensions` and reopen the side panel |

## Credits

Based on [Unlucko/ollama-browser-agent](https://github.com/Unlucko/ollama-browser-agent);
LinkedIn / Indeed Auto Apply added on top.

## License

MIT
