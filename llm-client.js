// Shared LLM client for the Manifest V3 service worker and side panel.
(function (global) {
  'use strict';
  var DEFAULTS = {
    provider: 'ollama',
    model: 'qwen2.5:7b-instruct',
    apiKey: '',
    baseUrl: 'https://openrouter.ai/api/v1'
  };

  async function getSettings() {
    var stored = await chrome.storage.local.get(['llmSettings', 'model']);
    var config = Object.assign({}, DEFAULTS, stored.llmSettings || {});
    if (!stored.llmSettings && stored.model) config.model = stored.model;
    return config;
  }

  function errorDetail(text) {
    try {
      var data = JSON.parse(text);
      return (data.error && (data.error.message || data.error)) || data.message || data.detail || text;
    } catch (e) { return text; }
  }

  async function request(url, init, timeoutMs, provider) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, timeoutMs || 120000);
    try {
      var response = await fetch(url, Object.assign({}, init, { signal: controller.signal }));
      var body = await response.text();
      if (!response.ok) {
        throw new Error(provider + ' returned HTTP ' + response.status + ': ' + String(errorDetail(body)).slice(0, 500));
      }
      try { return JSON.parse(body); }
      catch (e) { throw new Error(provider + ' returned an invalid response.'); }
    } catch (error) {
      if (error && error.name === 'AbortError') {
        throw new Error('The LLM request timed out. Try a faster model.');
      }
      throw error;
    } finally { clearTimeout(timer); }
  }

  function validate(config) {
    if (!config || !config.provider) throw new Error('Choose an LLM provider in LLM Settings.');
    if (!String(config.model || '').trim()) throw new Error('Enter a model ID in LLM Settings.');
    if (config.provider === 'gemini' && !String(config.apiKey || '').trim()) {
      throw new Error('Add your Gemini API key in LLM Settings.');
    }
    if (config.provider === 'openai-compatible') {
      if (!String(config.baseUrl || '').trim()) throw new Error('Enter the API base URL in LLM Settings.');
      var parsed;
      try { parsed = new URL(config.baseUrl); }
      catch (e) { throw new Error('The API base URL is not valid.'); }
      if (parsed.protocol !== 'https:' &&
          !(parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'))) {
        throw new Error('Use an HTTPS API URL (HTTP is allowed only for localhost).');
      }
      if (/openrouter\.ai$/i.test(parsed.hostname) && !String(config.apiKey || '').trim()) {
        throw new Error('Add your OpenRouter API key in LLM Settings.');
      }
    }
    if (['ollama', 'gemini', 'openai-compatible'].indexOf(config.provider) < 0) {
      throw new Error('Unsupported LLM provider: ' + config.provider);
    }
  }

  function jsonMessages(system, user, schema) {
    var prompt = String(system || '') +
      '\n\nReturn only valid JSON. Do not use Markdown fences or add commentary.';
    if (schema) prompt += '\nThe JSON must follow this schema:\n' + JSON.stringify(schema);
    return [
      { role: 'system', content: prompt },
      { role: 'user', content: String(user || '') }
    ];
  }

  async function chat(messages, options) {
    options = options || {};
    var config = options.config || await getSettings();
    validate(config);
    if (config.provider === 'ollama') return callOllama(config, messages, options);
    if (config.provider === 'gemini') return callGemini(config, messages, options);
    return callOpenAICompatible(config, messages, options);
  }

  async function callOllama(config, messages, options) {
    var base = 'http://localhost:11434';
    var payload = {
      model: config.model,
      messages: messages,
      stream: false,
      think: false,
      options: {
        temperature: options.temperature == null ? 0.2 : options.temperature,
        num_predict: options.maxTokens || 1200,
        num_ctx: 8192
      }
    };
    if (options.schema) payload.format = options.schema;
    var data = await request(base + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, options.timeoutMs || 180000, 'Ollama');
    var text = data && data.message && data.message.content;
    if (typeof text !== 'string') throw new Error('Ollama returned no message content.');
    return text;
  }

  async function callGemini(config, messages, options) {
    var systems = [];
    var contents = [];
    messages.forEach(function (message) {
      if (!message || !message.content) return;
      if (message.role === 'system') {
        systems.push(String(message.content));
        return;
      }
      var role = message.role === 'assistant' ? 'model' : 'user';
      var text = String(message.content);
      var last = contents[contents.length - 1];
      if (last && last.role === role) last.parts[0].text += '\n\n' + text;
      else contents.push({ role: role, parts: [{ text: text }] });
    });
    if (!contents.length) contents.push({ role: 'user', parts: [{ text: 'Reply with OK.' }] });
    var payload = {
      contents: contents,
      generationConfig: {
        temperature: options.temperature == null ? 0.2 : options.temperature,
        maxOutputTokens: options.maxTokens || 1200
      }
    };
    if (systems.length) payload.systemInstruction = { parts: [{ text: systems.join('\n\n') }] };
    if (options.schema) payload.generationConfig.responseMimeType = 'application/json';
    var url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
      encodeURIComponent(config.model.trim()) + ':generateContent';
    var data = await request(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': config.apiKey.trim()
      },
      body: JSON.stringify(payload)
    }, options.timeoutMs || 120000, 'Gemini');
    var parts = data && data.candidates && data.candidates[0] &&
      data.candidates[0].content && data.candidates[0].content.parts;
    var text = (parts || []).map(function (part) { return part.text || ''; }).join('');
    if (!text) {
      var reason = data && data.candidates && data.candidates[0] && data.candidates[0].finishReason;
      throw new Error('Gemini returned no text' + (reason ? ' (finish reason: ' + reason + ')' : '') + '.');
    }
    return text;
  }

  function openAIEndpoint(baseUrl) {
    var base = String(baseUrl || '').trim().replace(/\/+$/, '');
    return /\/chat\/completions$/i.test(base) ? base : base + '/chat/completions';
  }

  async function callOpenAICompatible(config, messages, options) {
    var payload = {
      model: config.model,
      messages: messages,
      temperature: options.temperature == null ? 0.2 : options.temperature,
      max_tokens: options.maxTokens || 1200
    };
    if (options.schema) payload.response_format = { type: 'json_object' };
    var headers = { 'Content-Type': 'application/json' };
    if (String(config.apiKey || '').trim()) headers.Authorization = 'Bearer ' + config.apiKey.trim();
    var endpoint = openAIEndpoint(config.baseUrl);
    if (/openrouter\.ai/i.test(endpoint)) {
      headers['HTTP-Referer'] = 'https://github.com/rishabhgupta-1/browserautoapplyagent';
      headers['X-Title'] = 'Browser Auto Apply Agent';
    }
    var data = await request(endpoint, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(payload)
    }, options.timeoutMs || 120000, 'OpenAI-compatible provider');
    var message = data && data.choices && data.choices[0] && data.choices[0].message;
    var content = message && message.content;
    if (Array.isArray(content)) content = content.map(function (part) { return part.text || ''; }).join('');
    if (typeof content !== 'string' || !content.trim()) throw new Error('The provider returned no message content.');
    return content;
  }

  function parseJSON(content) {
    var text = String(content || '').trim().replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\s*\x60{3}$/, '').trim();
    try { return JSON.parse(text); } catch (first) {
      var start = text.indexOf('{');
      var end = text.lastIndexOf('}');
      if (start >= 0 && end > start) {
        try { return JSON.parse(text.slice(start, end + 1)); } catch (second) {}
      }
      throw new Error('The model did not return valid JSON. Try another model or provider.');
    }
  }

  async function chatJSON(system, user, schema, options) {
    options = options || {};
    var content = await chat(jsonMessages(system, user, schema), Object.assign({}, options, { schema: schema }));
    return parseJSON(content);
  }

  global.LLMClient = {
    DEFAULTS: DEFAULTS,
    getSettings: getSettings,
    chat: chat,
    chatJSON: chatJSON
  };
})(self);
