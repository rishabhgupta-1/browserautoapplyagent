// Service-worker entry point.
// Loads the LLM adapter first, so every request background.js makes to the old Ollama URL
// is answered by the configured API (Gemini by default), then loads the original background script.
importScripts('llm.js', 'background.js');
