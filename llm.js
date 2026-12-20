// llm.js - provider-agnostic LLM client for the extension.
//
// The rest of the code base was written against Ollama's HTTP API:
//   POST http://localhost:11434/api/chat   (background.js, autoapply.js)
//   GET  http://localhost:11434/api/tags   (sidepanel.js)
// Instead of touching every call site, this file intercepts exactly those two requests and
// answers them from any OpenAI-compatible chat API (Gemini, OpenAI, Groq, OpenRouter, ...).
// Every other request goes to the real fetch().
//
// Loaded by: sidepanel.html (<script>) and background-loader.js (importScripts).
// Config lives in chrome.storage.local under "llmConfig" and is edited with the gear button
// in the side panel header.
(function (root) {
  'use strict';
  if (root.__llmShim) return;
  root.__llmShim = true;

  var STORAGE_KEY = 'llmConfig';
  var OLLAMA = 'http://localhost:11434';
  var nativeFetch = root.fetch.bind(root);

  // Model names change over time: edit the Model field if a provider says the model is unknown.
  var PRESETS = {
    gemini: {
      label: 'Google Gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      model: 'gemini-flash-latest',
      hint: 'Get a key at aistudio.google.com/apikey'
    },
    openai: {
      label: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      hint: 'Get a key at platform.openai.com/api-keys'
    },
    groq: {
      label: 'Groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'llama-3.3-70b-versatile',
      hint: 'Get a key at console.groq.com/keys'
    },
    openrouter: {
      label: 'OpenRouter',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'google/gemini-2.5-flash',
      hint: 'Get a key at openrouter.ai/keys'
    },
    custom: {
      label: 'Custom (OpenAI-compatible)',
      baseUrl: '',
      model: '',
      hint: 'Any server with a /chat/completions endpoint. Local servers (http://localhost...) do not need a key.'
    }
  };

  // ---------- config ----------
  async function getConfig() {
    var data = await chrome.storage.local.get(STORAGE_KEY);
    var c = data[STORAGE_KEY] || {};
    return {
      provider: c.provider || 'gemini',
      baseUrl: c.baseUrl || PRESETS.gemini.baseUrl,
      apiKey: c.apiKey || '',
      model: c.model || PRESETS.gemini.model
    };
  }

  async function setConfig(cfg) {
    var o = {};
    o[STORAGE_KEY] = cfg;
    await chrome.storage.local.set(o);
  }

  // ---------- helpers ----------
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // Models sometimes wrap JSON in ```json fences or add a sentence around it
  function cleanJson(text) {
    var t = String(text || '').trim();
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    try { JSON.parse(t); return t; } catch (e) {}
    var a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) {
      var s = t.slice(a, b + 1);
      try { JSON.parse(s); return s; } catch (e) {}
    }
    return t;
  }

  // For providers that reject response_format=json_schema: ask for JSON in the prompt instead
  function withSchemaHint(messages, schema) {
    var hint = 'Reply with ONLY a JSON object that matches this JSON schema (no prose, no code fences):\n' + JSON.stringify(schema);
    var out = messages.map(function (m) { return { role: m.role, content: m.content }; });
    if (out[0] && out[0].role === 'system') out[0].content += '\n\n' + hint;
    else out.unshift({ role: 'system', content: hint });
    return out;
  }

  function post(url, apiKey, body, signal) {
    var headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = 'Bearer ' + apiKey;
    return nativeFetch(url, { method: 'POST', headers: headers, body: JSON.stringify(body), signal: signal });
  }

  // ---------- the actual API call ----------
  // messages: [{role, content}]; opts: { schema?, temperature?, signal? }
  // Returns the answer text (clean JSON text when a schema is given).
  async function complete(messages, opts) {
    opts = opts || {};
    var cfg = await getConfig();
    var local = /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(cfg.baseUrl);
    if (!cfg.apiKey && !local) {
      throw new Error('No API key set. Click the gear button in the side panel header and add one.');
    }
    var url = cfg.baseUrl.replace(/\/+$/, '') + '/chat/completions';
    var body = { model: cfg.model, messages: messages };
    if (typeof opts.temperature === 'number') body.temperature = opts.temperature;
    if (opts.schema) {
      body.response_format = { type: 'json_schema', json_schema: { name: 'answer', schema: opts.schema } };
    }

    var res;
    var fellBack = false;
    for (var attempt = 0; attempt < 4; attempt++) {
      res = await post(url, cfg.apiKey, body, opts.signal);
      if (res.ok) break;
      // Provider does not support json_schema (or dislikes the schema): retry once in plain JSON mode
      if (opts.schema && !fellBack && (res.status === 400 || res.status === 422)) {
        fellBack = true;
        body.response_format = { type: 'json_object' };
        body.messages = withSchemaHint(messages, opts.schema);
        continue;
      }
      // Rate limit / transient server error: back off and retry
      if (res.status === 429 || res.status >= 500) {
        await sleep(1000 * Math.pow(2, attempt));
        continue;
      }
      break;
    }
    if (!res.ok) {
      var detail = '';
      try { detail = (await res.text()).slice(0, 300); } catch (e) {}
      throw new Error((PRESETS[cfg.provider] ? PRESETS[cfg.provider].label : 'LLM') + ' API ' + res.status + (detail ? ': ' + detail : ''));
    }

    var data = await res.json();
    var msg = data && data.choices && data.choices[0] && data.choices[0].message;
    var content = msg && msg.content;
    if (Array.isArray(content)) content = content.map(function (p) { return p.text || ''; }).join('');
    if (!content) throw new Error('The model returned an empty answer.');
    return opts.schema ? cleanJson(content) : content;
  }

  // ---------- Ollama-compatibility shim ----------
  function jsonResponse(obj) {
    return new Response(JSON.stringify(obj), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  root.fetch = async function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf(OLLAMA) !== 0) return nativeFetch(input, init);
    var path = url.slice(OLLAMA.length);

    // Model list: the side panel fills its dropdown from this. Always "succeeds" so the panel
    // finishes starting up; a missing key is reported when the first model call is made.
    if (path === '/api/tags') {
      var cfg = await getConfig();
      return jsonResponse({ models: [{ name: cfg.model }] });
    }

    if (path === '/api/chat') {
      var req = JSON.parse((init && init.body) || '{}');
      var schema = req.format && typeof req.format === 'object' ? req.format : null;
      var text = await complete(req.messages || [], {
        schema: schema,
        temperature: req.options && req.options.temperature,
        signal: init && init.signal
      });
      var c = await getConfig();
      return jsonResponse({ model: c.model, message: { role: 'assistant', content: text }, done: true });
    }

    return nativeFetch(input, init);
  };

  root.LLM = { getConfig: getConfig, setConfig: setConfig, complete: complete, PRESETS: PRESETS };

  // ---------- settings UI (side panel only) ----------
  function installUi() {
    var header = document.querySelector('.header');
    if (!header || document.getElementById('llmBtn')) return;

    var css = document.createElement('style');
    css.textContent =
      '.llm-btn{width:22px;height:22px;border-radius:50%;border:1.5px solid #555;background:none;color:#888;font-size:12px;line-height:1;cursor:pointer;padding:0;flex-shrink:0}' +
      '.llm-btn:hover{border-color:#ff6b00;color:#ff6b00}' +
      '.llm-btn.due{border-color:#ef4444;color:#fff;background:#ef4444}' +
      '.llm-pop{position:absolute;top:calc(100% + 6px);left:12px;right:12px;z-index:30;background:#141414;border:1px solid #ff6b00;border-radius:10px;padding:12px 14px;box-shadow:0 8px 24px #000a}' +
      '.llm-pop h4{font-size:12px;color:#ff6b00;margin-bottom:8px}' +
      '.llm-pop label{display:flex;flex-direction:column;gap:3px;font-size:10.5px;color:#888;margin-bottom:8px}' +
      '.llm-pop input,.llm-pop select{background:#1a1a1a;border:1px solid #2a2a2a;border-radius:6px;color:#e5e5e5;font:inherit;font-size:12px;padding:6px 8px;outline:none;width:100%}' +
      '.llm-pop input:focus,.llm-pop select:focus{border-color:#ff6b00}' +
      '.llm-pop .llm-hint{font-size:10.5px;color:#777;line-height:1.45;margin:-2px 0 8px}' +
      '.llm-pop .llm-row{display:flex;gap:8px}' +
      '.llm-pop button{border:none;border-radius:7px;padding:7px 12px;font-size:11.5px;font-weight:600;cursor:pointer}' +
      '.llm-pop .llm-save{background:#ff6b00;color:#fff;flex:1}' +
      '.llm-pop .llm-save:disabled{background:#5a2a00;color:#aaa;cursor:default}' +
      '.llm-pop .llm-close{background:#222;color:#bbb}' +
      '.llm-pop .llm-status{font-size:11px;margin-top:8px;line-height:1.45;word-break:break-word}' +
      '.llm-pop .llm-status.ok{color:#22c55e}.llm-pop .llm-status.err{color:#ef4444}.llm-pop .llm-status.info{color:#a78bfa}';
    document.head.appendChild(css);

    var btn = document.createElement('button');
    btn.id = 'llmBtn';
    btn.className = 'llm-btn';
    btn.title = 'AI model settings (provider, API key, model)';
    btn.textContent = '\u2699';
    var modelSel = document.getElementById('model');
    header.insertBefore(btn, modelSel || null);

    var pop = document.createElement('div');
    pop.className = 'llm-pop';
    pop.hidden = true;
    var options = Object.keys(PRESETS).map(function (k) {
      return '<option value="' + k + '">' + PRESETS[k].label + '</option>';
    }).join('');
    pop.innerHTML =
      '<h4>AI model</h4>' +
      '<label>Provider<select id="llmProvider">' + options + '</select></label>' +
      '<label>Base URL<input id="llmBase" type="text" spellcheck="false"></label>' +
      '<label>API key<input id="llmKey" type="password" autocomplete="off" spellcheck="false"></label>' +
      '<label>Model<input id="llmModel" type="text" spellcheck="false"></label>' +
      '<div class="llm-hint" id="llmHint"></div>' +
      '<div class="llm-row"><button class="llm-save" id="llmSave">Save &amp; test</button><button class="llm-close" id="llmClose">Close</button></div>' +
      '<div class="llm-status" id="llmStatus"></div>';
    header.appendChild(pop);

    var $ = function (id) { return document.getElementById(id); };

    function setStatus(text, cls) {
      var s = $('llmStatus');
      s.textContent = text || '';
      s.className = 'llm-status ' + (cls || '');
    }

    function applyPreset(key, keepValues) {
      var p = PRESETS[key] || PRESETS.custom;
      if (!keepValues && key !== 'custom') {
        $('llmBase').value = p.baseUrl;
        $('llmModel').value = p.model;
      }
      $('llmHint').textContent = p.hint || '';
    }

    function refreshModelSelect(cfg) {
      var sel = document.getElementById('model');
      if (!sel) return;
      sel.innerHTML = '';
      var o = document.createElement('option');
      o.value = o.textContent = cfg.model;
      sel.appendChild(o);
    }

    getConfig().then(function (cfg) {
      $('llmProvider').value = PRESETS[cfg.provider] ? cfg.provider : 'custom';
      $('llmBase').value = cfg.baseUrl;
      $('llmKey').value = cfg.apiKey;
      $('llmModel').value = cfg.model;
      applyPreset($('llmProvider').value, true);
      if (!cfg.apiKey) { btn.classList.add('due'); pop.hidden = false; }
    });

    $('llmProvider').addEventListener('change', function () { applyPreset(this.value, false); });

    btn.addEventListener('click', function (e) { e.stopPropagation(); pop.hidden = !pop.hidden; });
    $('llmClose').addEventListener('click', function () { pop.hidden = true; });
    document.addEventListener('click', function (e) {
      if (!pop.hidden && !pop.contains(e.target) && e.target !== btn) pop.hidden = true;
    });

    $('llmSave').addEventListener('click', async function () {
      var cfg = {
        provider: $('llmProvider').value,
        baseUrl: $('llmBase').value.trim(),
        apiKey: $('llmKey').value.trim(),
        model: $('llmModel').value.trim()
      };
      var local = /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(cfg.baseUrl);
      if (!/^https?:\/\//i.test(cfg.baseUrl)) { setStatus('Base URL must start with https://', 'err'); return; }
      if (!cfg.model) { setStatus('Enter a model name.', 'err'); return; }
      if (!cfg.apiKey && !local) { setStatus('Enter your API key.', 'err'); return; }

      var saveBtn = this;
      saveBtn.disabled = true;
      setStatus('Testing\u2026', 'info');
      await setConfig(cfg);
      refreshModelSelect(cfg);
      try {
        await complete([{ role: 'user', content: 'Reply with the single word: ok' }], { temperature: 0 });
        setStatus('Connected \u2713 (' + cfg.model + '). Saved.', 'ok');
        btn.classList.remove('due');
        var dot = document.getElementById('dot');
        if (dot && dot.className.indexOf('running') < 0) dot.className = 'dot ok';
      } catch (e) {
        setStatus('Saved, but the test call failed: ' + e.message, 'err');
      } finally {
        saveBtn.disabled = false;
      }
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installUi);
    else installUi();
  }
})(typeof self !== 'undefined' ? self : this);
