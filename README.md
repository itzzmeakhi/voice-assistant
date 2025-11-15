# Multilingual Voice Assistant (React)

A lightweight React-based voice assistant component that:
- Accepts speech input (speech → text) using the Web Speech API.
- Detects simple intents (time, translation, weather, greetings, set name).
- Calls a local LLM (Ollama) for general replies / translations.
- Optionally speaks assistant replies using the browser `speechSynthesis` API.
- Supports English and Hindi (EN/HI) with language switch and simple entity extraction.

> The repository contains a single React component `MultilingualVoiceAssistant` which can be dropped into any React app. UI uses Tailwind-style classes and `lucide-react` icons.

---

## Features

- Speech recognition (microphone → text) using `SpeechRecognition` / `webkitSpeechRecognition`.
- Text-to-speech with queueing and voice selection (`speechSynthesis`).
- Intent detection for:
  - `time` — returns current date & time.
  - `translation` — translate to English/Hindi via Ollama.
  - `weather` — fetches weather via OpenWeatherMap (requires API key).
  - `greeting` and `set_name`.
- Local LLM integration via Ollama HTTP API (`/v1/chat/completions`).
- Conversation context (keeps recent turns).
- Clear/undo controls and voice diagnostics.

---

## Quick demo commands

- "What time is it?"
- "Translate 'Good morning' to Hindi."
- "Weather in Mumbai"
- "Hi" / "Namaste" (will ask for your name if not set)
- "My name is Akhil"

---

## Requirements

- Modern browser with Web Speech APIs (Chrome/Edge have the best support).
- Node.js + npm / yarn for running the React app.
- Local Ollama server (or change `OLLAMA_BASE` to remote LLM endpoint). Example: `http://localhost:12345`.
- (Optional) OpenWeatherMap API key for weather lookups.

---

## Installation

1. Create a React app (if you don't have one):

```bash
npx create-vite@latest my-voice-assistant --template react
cd my-voice-assistant
```

2. Install dependencies used by the component (adjust if your project already has them):

```bash
npm install lucide-react
# Tailwind is optional — these classnames expect Tailwind; install if you want the same look:
# npm install -D tailwindcss postcss autoprefixer
# npx tailwindcss init -p
```

3. Add the component file (e.g. `src/components/MultilingualVoiceAssistant.jsx`) and paste the component code.

4. Import and use the component in your app:

```jsx
// src/App.jsx
import React from 'react';
import MultilingualVoiceAssistant from './components/MultilingualVoiceAssistant';

export default function App() {
  return (
    <div>
      <MultilingualVoiceAssistant />
    </div>
  );
}
```

5. Start the dev server:

```bash
npm run dev
# or
yarn dev
```

---

## Configuration / Environment

The component uses two external endpoints:

- **OLLAMA_BASE** — base URL for the LLM server (default in component: `http://localhost:12345`)
  - If your Ollama server runs on another host/port, update the `OLLAMA_BASE` constant or expose it via an env var and replace inside the component.
- **OpenWeatherMap API key** — used for weather lookups.
  - You can enter this in the small input box in the UI. Alternatively, pass via props or environment and store in `userPreferences.weatherApiKey`.

Suggested environment variables (optional pattern):

```env
VITE_OLLAMA_BASE=http://localhost:12345
VITE_OPENWEATHER_API_KEY=your_api_key_here
```

If you use `VITE_` env vars, access them in the component via `import.meta.env.VITE_OLLAMA_BASE`.

---

## Where the logic lives

- `SpeechRecognition` initialization & lifecycle — `useEffect` near the top.
- `handleSendMessage` — main router for intents:
  - local handlers for `time`, `translation`, `weather`
  - fallback to Ollama for general replies
- `processTranslation` — builds translation prompt + calls Ollama
- `processWeather` — calls OpenWeather API (requires key)
- `speechSynthesis` queue & helpers — `queueSpeech`, `speakNow`, `processNextInQueue`

---

## Browser support & permissions

- **SpeechRecognition**: Not all browsers support it. Chrome/Edge on desktop and mobile offer the best support; Safari support is limited or behind flags. If `Recognition` is not available, speech input will not work — the component falls back to text input.
- **speechSynthesis**: Widely supported in modern browsers but voice availability varies by OS/browser. Mobile browsers may have different voice sets.
- **Microphone access**: The browser will prompt for microphone permission. If you see a `not-allowed` or `permission denied` error, check browser site permissions.

---

## Troubleshooting

1. **Microphone doesn't work / recognition errors**
   - Ensure site has microphone permissions in browser settings.
   - Test with simple web demos (e.g., Web Speech API examples).
   - Check console logs — the component sets `error` state with friendly messages.

2. **No voices or voice blocked**
   - Some browsers require a user gesture before audio is allowed. Toggle voice after a user interaction.
   - Use the voice diagnostics button in the UI (🔍) to log voice availability.

3. **Ollama call fails**
   - Ensure `OLLAMA_BASE` is reachable and the server is running.
   - Check response code in DevTools network tab — the component expects `POST /v1/chat/completions`.
   - If you don't have local Ollama, the assistant will gracefully fall back to local static replies for time/translation/weather prompts.

4. **Weather returns error**
   - Supply a valid OpenWeatherMap API key in the UI or via env var.
   - Ensure correct city name and network access.

---

## Extending / Customization ideas

- Add more languages by extending the `languages` array (and ensuring translation prompts for new languages).
- Improve NLU: swap `detectIntentLimited` for a more robust intent classifier (e.g., Rasa, Dialogflow, or an LLM-based intent classifier).
- Save user preferences to `localStorage` for persistence.
- Replace Ollama with any REST LLM (OpenAI, Anthropic) — adapt the `fetch` request shape.

---

## Contributing

1. Fork the repo
2. Create a feature branch
3. Open a PR with changes and a short description

---

## License

MIT — feel free to reuse and adapt.

---

## Acknowledgements

- Uses browser Web Speech APIs (`SpeechRecognition`, `speechSynthesis`)
- Icons from `lucide-react`
- LLM interaction designed for Ollama's local server (`/v1/chat/completions`)

---

If you want, I can:
- Generate a runnable example repo (with `package.json`, Tailwind setup, and this component).
- Make the README include environment variable loading from `.env`.
- Add a CONTRIBUTING.md and CODE_OF_CONDUCT.
