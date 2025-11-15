import React, { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, Send, Globe, Volume2, Loader2, Trash2 } from 'lucide-react';

const OLLAMA_BASE = 'http://localhost:12345';

export default function MultilingualVoiceAssistant() {
  const [messages, setMessages] = useState([]);
  const messagesRef = useRef(messages);
  const [inputText, setInputText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState('en');
  const [userPreferences, setUserPreferences] = useState({
    name: '',
    preferredLanguage: 'en',
    voiceEnabled: false,
    weatherApiKey: ''
  });
  const [conversationContext, setConversationContext] = useState([]);
  const [error, setError] = useState('');
  const [pendingIntent, setPendingIntent] = useState(null);
  const [pendingPayload, setPendingPayload] = useState(null);
  const [welcomeShown, setWelcomeShown] = useState(false);

  const messagesEndRef = useRef(null);
  const recognitionRef = useRef(null);
  const synthRef = useRef(null);
  const voiceTestingRef = useRef(false);

  // speech queue refs
  const speechQueueRef = useRef([]);
  const speakingRef = useRef(false);

  const languages = [
    { code: 'en', name: 'English', flag: '🇬🇧', voice: 'en-US' },
    { code: 'hi', name: 'Hindi', flag: '🇮🇳', voice: 'hi-IN' }
  ];

  // keep a ref copy of messages so async callbacks can read latest
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  useEffect(() => { 
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); 
  }, [messages]);

  // Initialize speech recognition
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = false;
      recognitionRef.current.interimResults = false;

      recognitionRef.current.onresult = (e) => {
        const transcript = e.results[0][0].transcript;
        setInputText(transcript);
        setIsListening(false);
      };

      recognitionRef.current.onerror = () => {
        setIsListening(false);
        setError('Speech recognition error. Please try again.');
      };

      recognitionRef.current.onend = () => setIsListening(false);
    }

    return () => {
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch (e) {}
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Ensure voices are loaded (some browsers populate voices asynchronously)
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const vs = window.speechSynthesis.getVoices();
      console.log('Available voices:', vs.length);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => { window.speechSynthesis.onvoiceschanged = null; };
  }, []);

  // Show welcome message on mount (but don't speak it until voice is enabled)
  useEffect(() => {
    if (messages.length === 0 && !welcomeShown) {
      const welcomeText = 'Hi! I can tell the current date & time, translate between English and Hindi, and fetch weather for a city. What would you like me to do?';
      const welcome = { 
        role: 'assistant', 
        content: welcomeText, 
        language: selectedLanguage, 
        timestamp: new Date().toISOString(), 
        intent: 'greeting', 
        source: 'local' 
      };
      setMessages([welcome]);
      setConversationContext([{ role: 'assistant', content: welcomeText }]);
      setWelcomeShown(true);
    }
  }, [messages.length, welcomeShown, selectedLanguage]);

  // --- Speech queue implementation ---
  const enqueueSpeak = (text, lang) => {
    if (!userPreferences.voiceEnabled || !('speechSynthesis' in window)) return;
    speechQueueRef.current.push({ text, lang });
    if (!speakingRef.current) processSpeechQueue();
  };

  const processSpeechQueue = async () => {
    if (speakingRef.current) return;
    const next = speechQueueRef.current.shift();
    if (!next) {
      speakingRef.current = false;
      return;
    }
    speakingRef.current = true;

    // small wait to avoid races with previous cancel events
    await new Promise(res => setTimeout(res, 250));

    try {
      const utt = new SpeechSynthesisUtterance(next.text);
      const language = languages.find(l => l.code === next.lang) || languages[0];
      utt.lang = language.voice || language.code;
      utt.rate = 0.95;
      utt.volume = 1.0;

      utt.onstart = () => {
        // nothing special here
      };

      utt.onend = () => {
        synthRef.current = null;
        speakingRef.current = false;
        // process next item shortly
        setTimeout(processSpeechQueue, 50);
      };

      utt.onerror = (e) => {
        console.warn('Speech error (non-fatal):', e && e.error);
        synthRef.current = null;
        speakingRef.current = false;
        setTimeout(processSpeechQueue, 50);
      };

      synthRef.current = utt;
      window.speechSynthesis.speak(utt);
    } catch (err) {
      console.warn('processSpeechQueue failed', err);
      speakingRef.current = false;
      setTimeout(processSpeechQueue, 50);
    }
  };

  // Backwards-compatible speakText (uses queue)
  const speakText = (text, lang) => {
    enqueueSpeak(text, lang);
  };

  const toggleVoice = (enabled) => {
    setUserPreferences(prev => ({ ...prev, voiceEnabled: enabled }));
    setError('');

    if (enabled) {
      if ('speechSynthesis' in window) {
        // Cancel any pending speech so the test runs cleanly — then wait before speaking
        try {
          window.speechSynthesis.cancel();
        } catch (e) { /* ignore */ }

        // Safety timeout in case events never fire
        let safetyTimeout = setTimeout(() => {
          console.log('Voice test timeout - clearing flag');
          voiceTestingRef.current = false;
          safetyTimeout = null;
        }, 5000);

        const runTest = async () => {
          await new Promise(res => setTimeout(res, 350)); // slightly longer delay to reduce races

          const testUtterance = new SpeechSynthesisUtterance('Voice ready');
          testUtterance.volume = 0.5;
          testUtterance.rate = 1.2;
          testUtterance.lang = selectedLanguage === 'hi' ? 'hi-IN' : 'en-US';

          const cleanup = () => {
            if (safetyTimeout) {
              clearTimeout(safetyTimeout);
              safetyTimeout = null;
            }
            voiceTestingRef.current = false;
            console.log('Voice testing flag cleared');
          };

          testUtterance.onstart = () => {
            console.log('Voice test started');
            voiceTestingRef.current = true; // mark as running only when it actually starts
          };

          testUtterance.onend = () => {
            console.log('Voice test completed successfully');
            cleanup();

            // Read the last assistant message if there is one (enqueue so it plays after test)
            const lastMsg = messagesRef.current[messagesRef.current.length - 1];
            if (lastMsg && lastMsg.role === 'assistant') {
              setTimeout(() => enqueueSpeak(lastMsg.content, lastMsg.language || selectedLanguage), 250);
            }
          };

          testUtterance.onerror = (e) => {
            if (e && e.error === 'canceled') {
              console.log('Voice test canceled (expected in race conditions)');
            } else {
              console.warn('Voice test error:', e);
            }
            cleanup();

            if (e && e.error === 'not-allowed') {
              setError('Voice blocked. Click the page first, then try again.');
              setUserPreferences(prev => ({ ...prev, voiceEnabled: false }));
            } else if (e && e.error === 'audio-busy') {
              setError('Audio device busy. Wait a moment and try again.');
            }
          };

          // Speak the test utterance directly (bypass queue so test happens immediately)
          try {
            synthRef.current = testUtterance;
            window.speechSynthesis.speak(testUtterance);
          } catch (err) {
            console.warn('Failed to speak test utterance', err);
            cleanup();
            setUserPreferences(prev => ({ ...prev, voiceEnabled: false }));
          }
        };

        runTest();
      } else {
        setError('Voice synthesis not supported in this browser.');
        setUserPreferences(prev => ({ ...prev, voiceEnabled: false }));
      }
    } else {
      // Disable voice - cancel any ongoing speech and clear queue
      voiceTestingRef.current = false;
      speechQueueRef.current = [];
      try {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      } catch (e) {}
      synthRef.current = null;
      speakingRef.current = false;
    }
  };

  const toggleListening = () => {
    if (!recognitionRef.current) { 
      setError('Speech recognition not supported in this browser.'); 
      return; 
    }
    if (isListening) { 
      try { recognitionRef.current.stop(); } catch {} 
      setIsListening(false); 
    } else {
      const lang = languages.find(l => l.code === selectedLanguage) || languages[0];
      recognitionRef.current.lang = lang.voice;
      try { 
        recognitionRef.current.start(); 
        setIsListening(true); 
        setError(''); 
      } catch (err) { 
        setError('Could not start speech recognition. Check microphone permissions.'); 
      }
    }
  };

  const extractEntitiesForIntent = (text) => {
    const lower = text.toLowerCase();

    const langMatch = lower.match(/\b(?:to|into|in)\s+(hindi|हिन्दी|हिंदी|english|eng|अंग्रेज़ी|अंग्रेजी)\b/);
    let targetLang = null;
    if (langMatch) {
      const map = { 
        hindi: 'hi', 
        हिन्दी: 'hi', 
        हिंदी: 'hi', 
        english: 'en', 
        अंग्रेज़ी: 'en', 
        अंग्रेजी: 'en', 
        eng: 'en' 
      };
      targetLang = map[langMatch[1]] || null;
    }

    const cityMatch = lower.match(/\b(?:in|for|at)\s+([a-z\u00C0-\u017F\u0900-\u097F\s-]{2,40})/i);
    const city = cityMatch ? cityMatch[1].trim() : null;

    const asksTime = /\b(time|date|current time|what's the time|what is the time|current date|samay|तारीख|समय)\b/.test(lower);
    const asksTranslation = /\b(translate|translation|meaning|translate to|translate into|अनुवाद|का अर्थ)\b/.test(lower);
    const asksWeather = /\b(weather|forecast|temperature|climate|mausam|मौसम)\b/.test(lower);
    const asksGreeting = /^\s*(hi|hello|hey|namaste|नमस्ते)\b|[\s](hi|hello|hey|namaste|नमस्ते)\b/.test(lower);

    const nameMatch = text.match(/\b(?:my name is|i am|i'm|I'm|मेरा नाम)\s+([A-Za-z\u0900-\u097F\s]{2,30})/i);
    const name = nameMatch ? nameMatch[1].trim() : null;

    return { targetLang, city, asksTime, asksTranslation, asksWeather, asksGreeting, name };
  };

  const detectIntentLimited = (text) => {
    const { targetLang, city, asksTime, asksTranslation, asksWeather, asksGreeting, name } = extractEntitiesForIntent(text);

    if (asksGreeting) return { intent: 'greeting' };
    if (name) return { intent: 'set_name', name };
    if (asksTime) return { intent: 'time' };
    if (asksTranslation && targetLang) return { intent: 'translation', target: targetLang };
    if (asksTranslation && !targetLang) return { intent: 'translation', target: null };
    if (asksWeather && city) return { intent: 'weather', city };
    if (asksWeather && !city) return { intent: 'weather', city: null };
    return { intent: 'out_of_scope' };
  };

  const getSystemPrompt = (lang, mode = 'general') => {
    if (mode === 'translation') {
      if (lang === 'hi') {
        return 'You are a translator. The user will provide text to translate. Translate the text into Hindi. Reply ONLY with the Hindi translation, nothing else (no explanations, no commentary).';
      }
      return 'You are a translator. The user will provide text to translate. Translate the text into English. Reply ONLY with the English translation, nothing else (no explanations, no commentary).';
    }

    const prompts = {
      en: "You are a concise assistant. Answer in English unless asked otherwise. Keep responses short and friendly.",
      hi: "आप एक संक्षिप्त सहायक हैं। जब उपयोगकर्ता हिंदी चुनता है तो हिंदी में उत्तर दें। उत्तर संक्षिप्त और मित्रवत रखें।"
    };
    return prompts[lang] || prompts.en;
  };

  const addAssistantMessage = (content, lang, intent, source) => {
    const msg = {
      role: 'assistant',
      content,
      language: lang,
      timestamp: new Date().toISOString(),
      intent,
      source
    };
    setMessages(prev => [...prev, msg]);
    setConversationContext(prev => [...prev, { role: 'assistant', content }]);
    
    // Speak the message if voice is enabled (enqueue, so it will play in order)
    if (userPreferences.voiceEnabled) {
      enqueueSpeak(content, lang);
    }
  };

  const handleSendMessage = async () => {
    if (!inputText.trim() || isProcessing) return;

    const userMessage = { 
      role: 'user', 
      content: inputText.trim(), 
      language: selectedLanguage, 
      timestamp: new Date().toISOString() 
    };
    setMessages(prev => [...prev, userMessage]);

    const currentInput = inputText.trim();
    setInputText('');
    setIsProcessing(true);
    setError('');

    if (pendingIntent) {
      const slotValue = currentInput.trim();
      if (pendingIntent === 'weather_wait_city') {
        setPendingIntent(null);
        await processWeather(slotValue);
        setIsProcessing(false);
        return;
      }
      if (pendingIntent === 'translation_wait_target') {
        setPendingIntent(null);
        const map = { 
          hindi: 'hi', 
          हिन्दी: 'hi', 
          हिंदी: 'hi', 
          english: 'en', 
          अंग्रेज़ी: 'en', 
          अंग्रेजी: 'en', 
          eng: 'en' 
        };
        const normalized = map[slotValue.toLowerCase()] || null;
        if (!normalized) {
          const askAgain = selectedLanguage === 'hi' 
            ? 'मैंने समझा नहीं — कृपया अंग्रेज़ी या हिंदी चुनें।' 
            : 'I did not understand — please choose English or Hindi.';
          addAssistantMessage(askAgain, selectedLanguage, 'translation', 'local');
          setIsProcessing(false);
          return;
        }
        await processTranslation(pendingPayload || currentInput, normalized);
        setPendingPayload(null);
        setIsProcessing(false);
        return;
      }
      if (pendingIntent === 'get_name') {
        setPendingIntent(null);
        const nameValue = slotValue;
        setUserPreferences(prev => ({ ...prev, name: nameValue }));
        const reply = selectedLanguage === 'hi' 
          ? `ठीक है, मैंने आपका नाम ${nameValue} के रूप में सहेज लिया है।` 
          : `Got it — I've saved your name as ${nameValue}.`;
        addAssistantMessage(reply, selectedLanguage, 'set_name', 'local');
        setIsProcessing(false);
        return;
      }
    }

    const detection = detectIntentLimited(currentInput);
    const intent = detection.intent;

    try {
      if (intent === 'greeting') {
        if (userPreferences.name) {
          const msgText = selectedLanguage === 'hi' 
            ? `नमस्ते ${userPreferences.name}! मैं कैसे मदद कर सकता/सकती हूँ?` 
            : `Hi ${userPreferences.name}! How can I help you today?`;
          addAssistantMessage(msgText, selectedLanguage, 'greeting', 'local');
        } else {
          const askName = selectedLanguage === 'hi' ? 'आपका नाम क्या है?' : "What's your name?";
          addAssistantMessage(askName, selectedLanguage, 'greeting', 'local');
          setPendingIntent('get_name');
        }
        setIsProcessing(false);
        return;
      }

      if (intent === 'time') {
        const localeMap = { en: 'en-US', hi: 'hi-IN' };
        const locale = localeMap[selectedLanguage] || 'en-US';
        const formatted = new Date().toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
        addAssistantMessage(formatted, selectedLanguage, 'time', 'local');
        setIsProcessing(false);
        return;
      }

      if (intent === 'translation') {
        const target = detection.target;
        if (!target) {
          const question = selectedLanguage === 'hi' 
            ? 'किस भाषा में अनुवाद चाहिए? (अंग्रेज़ी/हिंदी)' 
            : 'Which language should I translate to? (English/Hindi)';
          addAssistantMessage(question, selectedLanguage, 'translation', 'local');
          setPendingIntent('translation_wait_target');
          setPendingPayload(currentInput);
          setIsProcessing(false);
          return;
        }
        await processTranslation(currentInput, target);
        setIsProcessing(false);
        return;
      }

      if (intent === 'weather') {
        const city = detection.city;
        if (!city) {
          const question = selectedLanguage === 'hi' 
            ? 'कृपया शहर का नाम बताइए।' 
            : 'Please provide the city name for weather information.';
          addAssistantMessage(question, selectedLanguage, 'weather', 'local');
          setPendingIntent('weather_wait_city');
          setIsProcessing(false);
          return;
        }
        await processWeather(city);
        setIsProcessing(false);
        return;
      }

      // For general queries use Ollama
      const system = { role: 'system', content: getSystemPrompt(selectedLanguage) };
      const msgs = [system, ...conversationContext.slice(-6), { role: 'user', content: currentInput }];

      try {
        const r = await fetch(`${OLLAMA_BASE}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            model: 'llama3.2:3b', 
            messages: msgs, 
            max_tokens: 220, 
            temperature: 0.5 
          })
        });
        if (!r.ok) {
          const txt = await r.text().catch(() => '');
          throw new Error(`Ollama error ${r.status} ${txt}`);
        }
        const data = await r.json();
        const assistantText = data?.choices?.[0]?.message?.content?.trim();
        if (!assistantText) throw new Error('Empty response from Ollama');

        addAssistantMessage(assistantText, selectedLanguage, 'general', 'ollama');
      } catch (ollamaErr) {
        console.warn('Ollama failed:', ollamaErr);
        const outMsg = selectedLanguage === 'hi' 
          ? 'माफ़ कीजिये — मैं अभी केवल तारीख/समय, अंग्रेज़ी/हिंदी अनुवाद और शहर-आधारित मौसम ही संभालता/सकती हूँ।' 
          : 'Sorry — I only handle current date & time, translations (English/Hindi), and weather for a given city right now.';
        addAssistantMessage(outMsg, selectedLanguage, 'out_of_scope', 'local');
      }
    } catch (err) {
      console.error('Intent handling error:', err);
      setError('An error occurred while processing your request.');
      const fallbackText = selectedLanguage === 'hi' 
        ? 'कुछ त्रुटि हुई। कृपया बाद में पुनः प्रयास करें।' 
        : 'Something went wrong — please try again later.';
      addAssistantMessage(fallbackText, selectedLanguage, 'fallback', 'local');
    }
    
    setIsProcessing(false);
  };

  const processTranslation = async (text, targetLang) => {
    let phrase = '';
    const quotedMatch = text.match(/["'](.+?)["']/);
    if (quotedMatch) {
      phrase = quotedMatch[1].trim();
    } else {
      const explicitMatch = text.match(/translate\s+(.+?)\s+(?:to|into|in)\s+(?:hindi|हिन्दी|हिंदी|english|eng|अंग्रेज़ी|अंग्रेजी)/i);
      if (explicitMatch && explicitMatch[1]) {
        phrase = explicitMatch[1].trim();
      } else {
        phrase = text.replace(/\btranslate\b/gi, '').replace(/\b(?:to|into|in)\s+(?:hindi|हिन्दी|हिंदी|english|eng|अंग्रेज़ी|अंग्रेजी)\b/gi, '').trim();
        if (!phrase || phrase.length < 2) phrase = text;
      }
    }

    const systemPrompt = { role: 'system', content: getSystemPrompt(targetLang, 'translation') };
    const userPrompt = { role: 'user', content: phrase };

    try {
      const r = await fetch(`${OLLAMA_BASE}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'llama3.2:3b', messages: [systemPrompt, userPrompt], max_tokens: 400, temperature: 0.0 })
      });
      if (!r.ok) {
        const t = await r.text().catch(() => '');
        throw new Error(`Ollama translation error ${r.status} ${t}`);
      }

      const d = await r.json();
      let translated = d?.choices?.[0]?.message?.content?.trim();
      if (!translated) throw new Error('No translation returned');

      translated = translated
        .replace(/^['\"]|['\"]$/g, '')
        .replace(/^Translation:\s*/i, '')
        .replace(/^Here's.*?:\s*/i, '')
        .trim();

      addAssistantMessage(translated, targetLang, 'translation', 'ollama');
    } catch (e) {
      console.warn('Translation failed:', e);
      const errMsg = selectedLanguage === 'hi' 
        ? 'अनुवाद उपलब्ध नहीं है। कृपया बाद में पुनः प्रयास करें।' 
        : 'Translation not available right now. Please try again later.';
      addAssistantMessage(errMsg, selectedLanguage, 'translation', 'local');
    }
  };

  const processWeather = async (city) => {
    const key = userPreferences.weatherApiKey || '';
    if (!key) {
      const msg = selectedLanguage === 'hi' 
        ? 'मौसम जानकारी प्राप्त करने के लिए API की आवश्यकता है।' 
        : 'Weather lookup requires an API key to fetch data.';
      addAssistantMessage(msg, selectedLanguage, 'weather', 'local');
      return;
    }

    try {
      const resp = await fetch(
        `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&units=metric&appid=${key}`
      );
      if (!resp.ok) { 
        const t = await resp.text().catch(() => ''); 
        throw new Error(`Weather API ${resp.status} ${t}`); 
      }
      const w = await resp.json();
      const desc = w?.weather?.[0]?.description || 'No description';
      const temp = w?.main?.temp;
      const weatherText = selectedLanguage === 'hi' 
        ? `वर्तमान मौसम ${city}: ${desc}, तापमान ${temp}°C` 
        : `Current weather in ${city}: ${desc}, temperature ${temp}°C`;
      addAssistantMessage(weatherText, selectedLanguage, 'weather', 'weather_api');
    } catch (err) {
      console.error('Weather fetch error', err);
      const msg = selectedLanguage === 'hi' 
        ? 'मौसम जानकारी प्राप्त करने में समस्या हुई।' 
        : 'Failed to fetch weather information.';
      addAssistantMessage(msg, selectedLanguage, 'weather', 'local');
    }
  };

  const handleKeyPress = (e) => { 
    if (e.key === 'Enter' && !e.shiftKey) { 
      e.preventDefault(); 
      handleSendMessage(); 
    } 
  };

  const clearConversation = () => {
    if (window.confirm('Are you sure you want to clear the conversation?')) {
      setMessages([]); 
      setConversationContext([]); 
      setError(''); 
      setPendingIntent(null); 
      setPendingPayload(null);
      setWelcomeShown(false);
    }
  };

  const renderMeta = (msg) => (
    <div className={`flex items-center gap-3 mt-3 text-xs opacity-80 ${msg.role === 'user' ? 'justify-end' : ''}`}>
      <span className="text-lg">{languages.find(l => l.code === msg.language)?.flag}</span>
      <span>{new Date(msg.timestamp).toLocaleTimeString()}</span>
      {msg.intent && (<span className="px-2 py-0.5 bg-black bg-opacity-10 rounded-full">{msg.intent}</span>)}
      {msg.source && (<span className={`px-2 py-0.5 rounded-full ${msg.source === 'ollama' || msg.source === 'weather_api' ? 'bg-green-500 bg-opacity-20' : 'bg-gray-500 bg-opacity-20'}`}>{msg.source === 'ollama' ? '🖥️ Ollama' : msg.source === 'weather_api' ? '🌦️ Weather' : '💾 Local'}</span>)}
    </div>
  );

  return (
    <div className="flex flex-col h-screen bg-gradient-to-br from-emerald-50 via-teal-50 to-cyan-50">
      {/* Header */}
      <div className="bg-white shadow-lg p-4 flex items-center justify-between border-b-2 border-emerald-500">
        <div className="flex items-center gap-3">
          <div className="bg-gradient-to-r from-emerald-500 to-teal-600 p-3 rounded-xl shadow-md">
            <Globe className="text-white" size={28} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Local Assistant (Date/Time • Translate • Weather)</h1>
            <p className="text-sm text-gray-600 flex items-center gap-2">
              <span className="inline-block w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
              Local LLM • English/Hindi
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <select value={selectedLanguage} onChange={(e) => setSelectedLanguage(e.target.value)} className="px-4 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent bg-white font-medium">
            {languages.map(lang => (
              <option key={lang.code} value={lang.code}>{lang.flag} {lang.name}</option>
            ))}
          </select>

          <label className="flex items-center gap-2 px-3 py-2 border-2 rounded-lg bg-white cursor-pointer hover:bg-gray-50">
            <input
              type="checkbox"
              checked={userPreferences.voiceEnabled}
              onChange={(e) => toggleVoice(e.target.checked)}
            />
            <Volume2 size={16} className="text-emerald-600" />
            <span className="text-sm font-medium text-gray-700">Enable voice</span>
          </label>

          <button onClick={clearConversation} className="p-2 hover:bg-red-50 rounded-lg transition-colors" title="Clear conversation"><Trash2 size={22} className="text-red-600"/></button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="px-4 py-3 text-sm bg-yellow-50 text-yellow-800 border-yellow-200 border-b">⚠️ {error}</div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {messages.length === 0 ? (
          <div className="text-center mt-20">
            <div className="bg-white rounded-full p-8 inline-block mb-6 shadow-xl"><Mic size={56} className="text-emerald-500"/></div>
            <h2 className="text-3xl font-bold text-gray-800 mb-3">Welcome!</h2>
            <p className="text-gray-600 mb-6 text-lg">This assistant handles current date/time, English↔Hindi translations, and weather for a city.</p>
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-fadeIn`}>
              <div className={`max-w-2xl px-5 py-4 rounded-2xl shadow-lg ${msg.role === 'user' ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white' : 'bg-white text-gray-800 border border-gray-200'}`}>
                <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                {renderMeta(msg)}
              </div>
            </div>
          ))
        )}


        {isProcessing && (
          <div className="flex justify-start animate-pulse">
            <div className="max-w-2xl px-5 py-4 rounded-2xl shadow-lg bg-white text-gray-800 border border-gray-200">
              <div className="flex items-center gap-3"><Loader2 className="animate-spin" size={20} /><span className="text-sm">Thinking...</span></div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Composer */}
      <div className="bg-white p-4 border-t border-gray-200">
        <div className="max-w-4xl mx-auto flex items-center gap-3">
          <button onClick={toggleListening} className={`p-3 rounded-lg border-2 ${isListening ? 'border-emerald-500 bg-emerald-50' : 'border-gray-200 bg-white'}`} title={isListening ? 'Stop listening' : 'Start listening'}>
            {isListening ? <Mic size={20} className="text-emerald-600"/> : <MicOff size={20} className="text-gray-500"/>}
          </button>

          <textarea value={inputText} onChange={(e) => setInputText(e.target.value)} onKeyDown={handleKeyPress} placeholder="Type a message or press the mic to speak..." className="flex-1 px-4 py-3 border-2 border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none h-12" />

          <div className="flex items-center gap-2">
            <button onClick={() => setInputText('')} className="px-3 py-2 rounded-lg hover:bg-gray-100" title="Clear text"><Trash2 size={18} className="text-red-500"/></button>
            <button onClick={handleSendMessage} disabled={isProcessing} className={`px-4 py-2 rounded-lg text-white ${isProcessing ? 'bg-emerald-300 cursor-not-allowed' : 'bg-emerald-500 hover:bg-emerald-600'}`} title="Send message"><Send size={18}/></button>
          </div>
        </div>
      </div>
    </div>
  );
}
