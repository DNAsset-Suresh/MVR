import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  IconMicrophone,
  IconClose,
  IconSpeaker,
  IconSpeakerMute,
  IconTrash,
  IconAlertCircle,
  IconSparkle
} from '../Icons';
import { AudioWaveform } from './AudioWaveform';
import './VoiceAssistant.css';

const API_BASE_URL = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL)
  ? import.meta.env.VITE_API_URL
  : 'http://localhost:5005';

const formatCurrentTime = () => {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const GREETINGS = {
  'ta-IN': 'வணக்கம்! நான் உங்கள் MVR Assistant தமிழ் குரல் AI உதவியாளர். பேசுங்கள், நான் உங்களுக்கு பதிலளிக்கிறேன்.',
  'en-IN': 'Welcome! I am MVR Assistant, your AI voice assistant. Feel free to speak or ask about speaking topics, availability, or session bookings.'
};

const QUICK_PROMPTS = {
  'ta-IN': [
    { label: '🎤 MVR யார்?', prompt: 'MVR யார்?' },
    { label: '📚 MVR எழுதிய நூல்கள்', prompt: 'அவர் எழுதிய புத்தகங்கள் என்னென்ன?' },
    { label: '🏆 பெற்ற விருதுகள்', prompt: 'அவர் பெற்ற விருதுகள் என்ன?' },
    { label: '🤝 சமூக சேவைகள்', prompt: 'அவருடைய சமூக சேவைகள் என்ன?' },
    { label: '🏠 முகப்புப் பக்கம்', prompt: 'Jarvis, முகப்புப் பக்கத்தைத் திற', section: '#hero' },
    { label: '📚 புத்தகங்கள் வாங்க', prompt: 'Jarvis, ஆன்லைன் புத்தகப் பிரிவைத் திற', section: '#bookstore' },
    { label: '🎯 சேவைகள்', prompt: 'சேவைகள் பிரிவுக்குச் செல்', section: '#services' },
    { label: '📅 நேர அட்டவணை', prompt: 'நேர அட்டவணையைக் காட்டு', section: '#availability' },
    { label: '✍️ அமர்வு முன்பதிவு', prompt: 'முன்பதிவு பக்கத்திற்குச் செல்', section: '#booking' },
    { label: '📞 தொடர்பு விபரம்', prompt: 'தொடர்பு பிரிவைத் திற', section: '#contact' },
    { label: '💡 வலைத்தள விபரம்', prompt: 'இந்த வலைத்தளத்தில் என்னென்ன உள்ளன?' }
  ],
  'en-IN': [
    { label: '🎤 Who is MVR?', prompt: 'Who is MVR?' },
    { label: '📚 Books Authored', prompt: 'Which books has he written?' },
    { label: '🏆 Awards Conferred', prompt: 'What awards has he received?' },
    { label: '🤝 Social Service', prompt: 'Tell me about his social service.' },
    { label: '🏠 Open Home', prompt: 'Jarvis, open the home page', section: '#hero' },
    { label: '📚 Buy Books Online', prompt: 'Jarvis, open online book purchase', section: '#bookstore' },
    { label: '🎯 Services', prompt: 'Open services section', section: '#services' },
    { label: '📅 Availability', prompt: 'Show me availability', section: '#availability' },
    { label: '✍️ Booking', prompt: 'Go to the booking page', section: '#booking' },
    { label: '📞 Contact Details', prompt: 'Open the contact page', section: '#contact' },
    { label: '💡 Website Overview', prompt: 'What is available on this website?' }
  ]
};

const VALID_SECTION_ANCHORS = [
  '#hero',
  '#achievements',
  '#services',
  '#bookstore',
  '#events',
  '#availability',
  '#booking',
  '#media',
  '#about',
  '#contact'
];

export const VoiceAssistant = () => {
  const [isOpen, setIsOpen] = useState(false);
  // Assistant states: 'idle' | 'listening' | 'processing' | 'speaking' | 'error'
  const [status, setStatus] = useState('idle');
  const isLoading = status === 'processing';
  // Language mode: 'ta-IN' | 'en-IN'
  const [language, setLanguage] = useState('ta-IN');
  const [inputText, setInputText] = useState('');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [latestResponse, setLatestResponse] = useState('');
  const [errorMessage, setErrorMessage] = useState(null);
  const [backendStatus, setBackendStatus] = useState('checking'); // 'online' | 'offline' | 'checking'
  const [continuousMode] = useState(false);
  const [showHistory, setShowHistory] = useState(false); // Toggle transcript view
  const [bookingDraft, setBookingDraft] = useState(null); // Active dynamic voice booking draft
  const [confirmedResult, setConfirmedResult] = useState(null); // Last confirmed booking receipt & email status
  const bookingDraftRef = useRef(null);
  const conversationIdRef = useRef(null);
  const requestBusyRef = useRef(false);
  const pendingRequestRef = useRef(null);
  const captureGenerationRef = useRef(0);
  const transcriptRef = useRef('');
  const recordingTimerRef = useRef(null);
  const finishCaptureRef = useRef(null);
  const cloudSpeechReadyRef = useRef(false);
  const panelOpenRef = useRef(isOpen);
  useEffect(() => {
    panelOpenRef.current = isOpen;
  }, [isOpen]);

  // Deriving browser capabilities
  const sttSupported = typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  const ttsSupported = typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined';

  const initialGreeting = {
    id: 1,
    sender: 'assistant',
    text: GREETINGS[language] || GREETINGS['ta-IN'],
    time: 'Now'
  };

  const [messages, setMessages] = useState([initialGreeting]);

  const recognitionRef = useRef(null);
  const messagesEndRef = useRef(null);
  const panelRef = useRef(null);
  const activeAudioRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const ttsAbortControllerRef = useRef(null);
  const silenceTimerRef = useRef(null);
  const continuousRestartTimerRef = useRef(null);
  const isContinuousActiveRef = useRef(continuousMode);
  // Track navigation history to support "Go back to the previous section"
  const navigationHistoryRef = useRef([]);
  const startListeningRef = useRef(null);

  // Helper to determine the section currently closest to top of viewport
  const getCurrentSectionAnchor = useCallback(() => {
    if (typeof document === 'undefined') return '#hero';
    let bestSection = '#hero';
    let minDistance = Infinity;
    VALID_SECTION_ANCHORS.forEach((id) => {
      const el = document.querySelector(id);
      if (el) {
        const rect = el.getBoundingClientRect();
        const dist = Math.abs(rect.top - 80);
        if (dist < minDistance) {
          minDistance = dist;
          bestSection = id;
        }
      }
    });
    return bestSection;
  }, []);

  // Safe client-side execution of assistant actions (Page navigation & scrolling)
  const performClientAction = useCallback((action) => {
    if (!action || typeof action !== 'object') return false;

    const actionType = action.type || action.name || action.action;

    // Cart and Checkout voice interaction
    if (actionType === 'showCart' || action.action === 'showCart') {
      const el = document.querySelector('#bookstore');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.dispatchEvent(new CustomEvent('mvr_open_cart'));
      return true;
    }

    if (actionType === 'proceedToCheckout' || action.action === 'proceedToCheckout') {
      const el = document.querySelector('#bookstore');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.dispatchEvent(new CustomEvent('mvr_open_checkout'));
      return true;
    }

    // Dynamic Voice Booking Confirmation
    if (actionType === 'bookingConfirmed') {
      const ref = action.referenceCode;
      if (!ref || !action.booking?.reference_code) return false;
      try {
        const stored = JSON.parse(localStorage.getItem('mvr_booking_inquiries') || '[]');
        const newRecord = {
          referenceCode: ref,
          serviceType: action.booking?.service_type || '',
          eventDate: action.booking?.event_date || '',
          preferredSlot: action.booking?.preferred_slot || '',
          eventFormat: action.booking?.event_format || '',
          audienceSize: action.booking?.audience_size || '',
          organizerName: action.booking?.organizer_name || '',
          email: action.booking?.email || '',
          phone: action.booking?.phone || '',
          organization: action.booking?.organization || '',
          city: action.booking?.city || '',
          themeNotes: 'Voice Assistant Booking',
          status: 'Confirmed',
          createdAt: new Date().toISOString()
        };
        const updated = [newRecord, ...stored.filter((i) => i.referenceCode !== ref)].slice(0, 50);
        localStorage.setItem('mvr_booking_inquiries', JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent('mvr-bookings-updated', { detail: updated }));
      } catch (e) {
        console.warn('Could not cache voice booking in localStorage:', e);
      }
      window.dispatchEvent(new CustomEvent('mvr-availability-updated', {
        detail: { type: 'booking_created', date: action.booking?.event_date }
      }));
      const el = document.querySelector('#booking');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return true;
    }

    // 1. Safe section navigation
    if (actionType === 'navigate_to_page' || actionType === 'navigate' || action.targetSection) {
      const target = action.targetSection || action.section;
      if (!target || !VALID_SECTION_ANCHORS.includes(target)) {
        console.warn('[Jarvis Navigation]: Invalid or disallowed target section:', target);
        return false;
      }

      // Record current section in history before moving
      const current = getCurrentSectionAnchor();
      if (current && current !== target) {
        navigationHistoryRef.current.push(current);
        if (navigationHistoryRef.current.length > 20) {
          navigationHistoryRef.current.shift();
        }
      }

      const targetEl = document.querySelector(target);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        targetEl.classList.remove('section-jarvis-nav-focus');
        void targetEl.offsetWidth; // Force reflow for animation restart
        targetEl.classList.add('section-jarvis-nav-focus');
        setTimeout(() => {
          targetEl.classList.remove('section-jarvis-nav-focus');
        }, 2500);
        return true;
      }
      return false;
    }

    // 2. Safe scroll page control
    if (actionType === 'scrollPage' || actionType === 'scroll_page') {
      const direction = action.direction;
      if (direction === 'top') {
        const current = getCurrentSectionAnchor();
        if (current) navigationHistoryRef.current.push(current);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return true;
      }
      if (direction === 'bottom') {
        const current = getCurrentSectionAnchor();
        if (current) navigationHistoryRef.current.push(current);
        window.scrollTo({ top: document.documentElement.scrollHeight || document.body.scrollHeight, behavior: 'smooth' });
        return true;
      }
      if (direction === 'previous' || direction === 'back') {
        const previousTarget = navigationHistoryRef.current.pop();
        if (previousTarget) {
          const prevEl = document.querySelector(previousTarget);
          if (prevEl) {
            prevEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            prevEl.classList.remove('section-jarvis-nav-focus');
            void prevEl.offsetWidth;
            prevEl.classList.add('section-jarvis-nav-focus');
            setTimeout(() => {
              prevEl.classList.remove('section-jarvis-nav-focus');
            }, 2500);
            return true;
          }
        }
        // Fallback: If no section in history, scroll to top safely
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return true;
      }
    }

    return false;
  }, [getCurrentSectionAnchor]);

  // Keep continuous mode ref in sync
  useEffect(() => {
    isContinuousActiveRef.current = continuousMode;
  }, [continuousMode]);

  // Stop all active audio, recognition, recording, and pending timers
  const stopAllAudio = useCallback(() => {
    captureGenerationRef.current++;
    clearTimeout(recordingTimerRef.current);
    finishCaptureRef.current = null;
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (continuousRestartTimerRef.current) {
      clearTimeout(continuousRestartTimerRef.current);
      continuousRestartTimerRef.current = null;
    }

    // 1. Abort SpeechRecognition
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
    }

    // 2. Stop MediaRecorder & mic tracks
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      } catch {
        // ignore
      }
      mediaStreamRef.current = null;
    }

    // 3. Stop HTML5 Audio playback
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.pause();
        activeAudioRef.current.currentTime = 0;
        activeAudioRef.current.src = '';
      } catch {
        // ignore
      }
      activeAudioRef.current = null;
    }

    // 4. Cancel browser SpeechSynthesis
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }

    // 5. Abort in-flight network request
    if (ttsAbortControllerRef.current) {
      try {
        ttsAbortControllerRef.current.abort();
      } catch {
        // ignore
      }
      ttsAbortControllerRef.current = null;
    }

    setStatus((prev) => (prev === 'listening' || prev === 'speaking' ? 'idle' : prev));
  }, []);

  const handleClose = useCallback(() => {
    panelOpenRef.current = false;
    stopAllAudio();
    setIsOpen(false);
  }, [stopAllAudio]);

  const handleOpen = useCallback(() => {
    panelOpenRef.current = true;
    setIsOpen(true);
    setErrorMessage(null);
    setLatestResponse((prev) => prev || GREETINGS[language] || GREETINGS['ta-IN']);
    // Microphone starts only after the microphone button is pressed.
  }, [language]);

  // Hero entry point opens Jarvis; microphone starts only through its existing control.
  useEffect(() => {
    const openFromHero = () => handleOpen();
    window.addEventListener('mvr-open-jarvis', openFromHero);
    return () => window.removeEventListener('mvr-open-jarvis', openFromHero);
  }, [handleOpen]);

  // Keyboard accessibility: Close on ESC key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleClose]);

  // Check backend health and voice capabilities
  useEffect(() => {
    let isMounted = true;
    const checkBackend = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/assistant/health`, {
          signal: AbortSignal.timeout(2500)
        });
        if (res.ok && isMounted) {
          const data = await res.json();
          setBackendStatus(data.status === 'initialized' ? 'online' : 'offline');
          cloudSpeechReadyRef.current = Boolean(data.cloudSpeechConfigured);
        } else if (isMounted) {
          setBackendStatus('offline');
        }
      } catch {
        if (isMounted) {
          setBackendStatus('offline');
        }
      }
    };

    checkBackend();
    return () => {
      isMounted = false;
    };
  }, []);

  // Warm up Speech Synthesis Voices if supported
  useEffect(() => {
    if (!ttsSupported || typeof window === 'undefined' || !window.speechSynthesis) return;
    window.speechSynthesis.getVoices();
  }, [ttsSupported]);



  // Play base64 MP3 synthesized audio safely
  const playAudioContent = useCallback((base64Audio) => {
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.pause();
        activeAudioRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      activeAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }

    try {
      const audio = new Audio(`data:audio/mp3;base64,${base64Audio}`);
      activeAudioRef.current = audio;

      audio.onplay = () => {
        setStatus('speaking');
      };

      audio.onended = () => {
        setStatus('idle');
        activeAudioRef.current = null;

        // Gemini Live Continuous Mode: Auto-rearm listening after speech ends
        if (isContinuousActiveRef.current && isOpen) {
          continuousRestartTimerRef.current = setTimeout(() => {
            if (startListeningRef.current) {
              startListeningRef.current();
            }
          }, 600);
        }
      };

      audio.onerror = (e) => {
        console.warn('[Audio playback error]:', e);
        setStatus('idle');
        activeAudioRef.current = null;
      };

      audio.play().catch((err) => {
        console.warn('[Audio play() interrupted]:', err.message);
        setStatus('idle');
        activeAudioRef.current = null;
      });
    } catch (err) {
      console.warn('[Audio initialization failed]:', err);
      setStatus('idle');
    }
  }, [isOpen]);

  // Text-To-Speech Speech Synthesis (Cloud Neural TTS with Web Speech Fallback)
  const speakText = useCallback(async (text, explicitLang = null) => {
    if (!text || typeof text !== 'string' || !text.trim()) {
      return;
    }

    stopAllAudio();
    setStatus('speaking');

    const hasTamilScript = /[\u0B80-\u0BFF]/.test(text);
    const langToUse = hasTamilScript ? 'ta-IN' : (explicitLang === 'ta-IN' ? 'en-IN' : (explicitLang || language));

    // 1. Try Google Cloud TTS via Backend endpoint if backend is online
    if (backendStatus === 'online' && cloudSpeechReadyRef.current && text.length <= 950) {
      try {
        const abortCtrl = new AbortController();
        ttsAbortControllerRef.current = abortCtrl;

        const res = await fetch(`${API_BASE_URL}/api/assistant/tts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            language: langToUse,
            gender: 'FEMALE'
          }),
          signal: abortCtrl.signal
        });

        if (res.ok) {
          const data = await res.json();
          if (data.success && data.audioContent) {
            playAudioContent(data.audioContent);
            return;
          }
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.warn('[Cloud TTS call failed, falling back to Web Speech]:', err.message);
        } else {
          return;
        }
      }
    }

    // 2. Client-side Fallback: Browser Web SpeechSynthesis
    if (ttsSupported && typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();

        const utterance = new SpeechSynthesisUtterance(text);
        const voices = window.speechSynthesis.getVoices();

        if (langToUse === 'en-IN') {
          const englishVoice = voices.find(v => v.lang === 'en-IN') || voices.find(v => v.lang.startsWith('en'));
          if (englishVoice) {
            utterance.voice = englishVoice;
            utterance.lang = 'en-IN';
          } else {
            utterance.lang = 'en-IN';
          }
        } else {
          utterance.lang = 'ta-IN';
          const tamilVoice = voices.find(
            (v) => v.lang === 'ta-IN' || v.lang.startsWith('ta') || v.name.toLowerCase().includes('tamil')
          );
          if (tamilVoice) {
            utterance.voice = tamilVoice;
          } else if (voices.length > 0) {
            // Device lacks a local Tamil TTS voice; keep text response visible without error spam
            setStatus('idle');
            return;
          }
        }

        utterance.rate = 0.95;
        utterance.pitch = 1.0;

        utterance.onstart = () => setStatus('speaking');
        utterance.onend = () => {
          setStatus('idle');
          if (isContinuousActiveRef.current && isOpen) {
            continuousRestartTimerRef.current = setTimeout(() => {
              if (startListeningRef.current) {
                startListeningRef.current();
              }
            }, 600);
          }
        };
        utterance.onerror = () => setStatus('idle');

        window.speechSynthesis.speak(utterance);
        return;
      } catch {
        setStatus('idle');
      }
    }

    setStatus('idle');
  }, [backendStatus, ttsSupported, stopAllAudio, playAudioContent, isOpen, language]);

  // Handle sending message to Backend Gemini AI Orchestrator
  const handleSendMessage = useCallback(async (customText = null, explicitAction = null) => {
    const textToSend = (customText !== null ? customText : inputText).trim();
    if (!textToSend || requestBusyRef.current) return;
    requestBusyRef.current = true;

    stopAllAudio();
    setLiveTranscript('');
    setInputText('');
    setStatus('processing');
    setErrorMessage(null);

    const userMsg = {
      id: Date.now(),
      sender: 'user',
      text: textToSend,
      time: formatCurrentTime()
    };

    setMessages((prev) => [...prev, userMsg]);

    try {
      // Prepare multi-turn history
      const historyToSend = messages
        .filter((m) => m.sender === 'user' || m.sender === 'assistant')
        .slice(-8)
        .map((m) => ({
          role: m.sender === 'user' ? 'user' : 'model',
          text: m.text || ''
        }));

      const payload = {
        message: textToSend,
        language,
        history: historyToSend,
        conversationId: conversationIdRef.current,
        requestId: pendingRequestRef.current?.text === textToSend
          ? pendingRequestRef.current.id
          : (pendingRequestRef.current = { text: textToSend, id: crypto.randomUUID() }).id,
        includeAudio: true
      };
      if (explicitAction?.action) {
        payload.action = explicitAction.action;
        payload.actionArgs = explicitAction.actionArgs || {};
      }

      const response = await fetch(`${API_BASE_URL}/api/assistant/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000)
      });

      if (response.ok) {
        const data = await response.json();
        pendingRequestRef.current = null;
        if (data.conversationId) conversationIdRef.current = data.conversationId;
        if (data.conversationExpired) conversationIdRef.current = null;
        if (!panelOpenRef.current) {
          setStatus('idle');
          return;
        }
        const isGemini = data.meta?.provider === 'google_gemini';
        const replyText = data.reply?.text || (language === 'en-IN' ? data.reply?.english : data.reply?.tamil) || (language === 'en-IN' ? 'I could not complete that request. Please try again.' : 'கோரிக்கையை முடிக்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.');

        // Synchronize booking draft
        if (data.bookingDraft !== undefined) {
          setBookingDraft(data.bookingDraft);
          bookingDraftRef.current = data.bookingDraft;
          if (data.bookingDraft) {
            setConfirmedResult(null);
          }
        }
        if (data.action?.type === 'bookingConfirmed' && data.referenceCode) {
          setBookingDraft(null);
          bookingDraftRef.current = null;
          setConfirmedResult({
            referenceCode: data.referenceCode,
            booking: data.action?.booking || null,
            emailDelivery: data.emailDelivery || data.action?.emailDelivery || null,
            applicablePriceInr: data.action?.applicablePriceInr ?? 0,
            duplicate: Boolean(data.action?.duplicate)
          });
        } else if (data.action?.type === 'bookingCancelled' || data.intent === 'voice_booking_cancelled') {
          setBookingDraft(null);
          bookingDraftRef.current = null;
        }

        // If backend requested safe navigation or scroll action, trigger client action
        if (data.success && data.action) {
          performClientAction(data.action);
        }

        const assistantMsg = {
          id: Date.now() + 1,
          sender: 'assistant',
          text: replyText,
          isGemini,
          geminiModel: data.meta?.model,
          isDevMode: !isGemini,
          time: formatCurrentTime()
        };

        setMessages((prev) => [...prev, assistantMsg]);
        setLatestResponse(replyText);
        setBackendStatus('online');

        // Speech-to-Speech: If server returned base64 audio, play immediately
        if (data.audio?.audioContent) {
          playAudioContent(data.audio.audioContent);
          return;
        }

        // Otherwise synthesize audio via client TTS fallback
        if (replyText) {
          speakText(replyText, /[\u0B80-\u0BFF]/.test(replyText) ? 'ta-IN' : 'en-IN');
        } else {
          setStatus('idle');
        }
        return;
      }

      const errData = await response.json().catch(() => null);
      if (response.status < 500) {
        pendingRequestRef.current = null;
      }
      if (!panelOpenRef.current) {
        setStatus('idle');
        return;
      }
      if (errData?.error) {
        setErrorMessage(errData.error);
        setStatus('error');
        isContinuousActiveRef.current = false;
        return;
      }
    } catch (err) {
      console.warn('[Gemini AI Voice API Fallback]:', err.message);
      setBackendStatus('offline');
    } finally {
      requestBusyRef.current = false;
    }

    if (!panelOpenRef.current) {
      setStatus('idle');
      return;
    }
    const isBookingPending = Boolean(bookingDraftRef.current?.active || bookingDraftRef.current?.awaitingConfirmation);
    const replyText = isBookingPending
      ? (language === 'en-IN'
        ? 'The server could not return a result. If you were confirming a booking, retry the same confirmation to check its status; do not start a duplicate booking.'
        : 'Server பதில் கிடைக்கவில்லை. Booking உறுதிப்படுத்தியிருந்தால், புதிய booking தொடங்காமல் அதே உறுதிப்படுத்தலை மீண்டும் சொல்லி நிலையைச் சரிபார்க்கவும்.')
      : (language === 'en-IN'
        ? 'The server is temporarily unreachable. Please check your connection and try again.'
        : 'Server இணைப்பு தற்காலிகமாக கிடைக்கவில்லை. சிறிது நேரம் கழித்து மீண்டும் முயற்சிக்கவும்.');
    setErrorMessage(replyText);
    setMessages(previous => [...previous, { id: Date.now(), sender: 'assistant', text: replyText, time: formatCurrentTime() }]);
    setLatestResponse(replyText);
    isContinuousActiveRef.current = false;
    speakText(replyText, language);
  }, [inputText, messages, playAudioContent, speakText, stopAllAudio, language, performClientAction]);

  // Speech recognition owns one capture at a time. Each capture has a generation
  // so late permission, recorder, or cloud callbacks cannot submit a cancelled turn.
  const startListening = useCallback(async () => {
    if (requestBusyRef.current) return;
    stopAllAudio();
    const generation = captureGenerationRef.current;
    const active = () => generation === captureGenerationRef.current && panelOpenRef.current;
    transcriptRef.current = '';
    setLiveTranscript(''); setInputText(''); setErrorMessage(null);
    let submitted = false;
    let recorder = null;
    let recognition = null;
    let stream = null;
    const chunks = [];
    const release = () => {
      clearTimeout(recordingTimerRef.current);
      stream?.getTracks().forEach(track => track.stop());
      if (mediaStreamRef.current === stream) mediaStreamRef.current = null;
    };
    const fail = message => {
      if (!active() || submitted) return;
      submitted = true; release();
      setErrorMessage(message); setStatus('error');
      // Speak the error once; do not automatically rearm after an error.
      isContinuousActiveRef.current = false;
      speakText(message, language);
    };
    const send = transcript => {
      if (!active() || submitted || !transcript?.trim()) return;
      submitted = true; release();
      setLiveTranscript(transcript);
      handleSendMessage(transcript);
    };
    const finish = () => {
      if (!active() || submitted) return;
      try { recognition?.stop(); } catch { /* already stopped */ }
      if (transcriptRef.current.trim()) { send(transcriptRef.current); return; }
      if (recorder?.state === 'recording') recorder.stop();
      else fail(language === 'en-IN' ? 'I did not hear any speech. Please tap the microphone and try again.' : 'பேச்சு கேட்கவில்லை. மைக்கைத் தொட்டு மீண்டும் பேசுங்கள்.');
    };
    finishCaptureRef.current = finish;
    if (!navigator.mediaDevices?.getUserMedia && !sttSupported) {
      fail(language === 'en-IN' ? 'Voice input is unavailable in this browser. Please use a browser that supports microphone input.' : 'இந்த browser-ல் குரல் உள்ளீடு கிடைக்கவில்லை. மைக் வசதியுள்ள browser-ஐ பயன்படுத்துங்கள்.');
      return;
    }
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!active()) { release(); return; }
        mediaStreamRef.current = stream;
      }
    } catch {
      fail(language === 'en-IN' ? 'Microphone access is unavailable. Please allow microphone permission and try again.' : 'மைக் அணுகல் கிடைக்கவில்லை. மைக் அனுமதி கொடுத்து மீண்டும் முயற்சிக்கவும்.');
      return;
    }
    // Record only when a configured server fallback can process the audio.
    if (stream && cloudSpeechReadyRef.current && typeof MediaRecorder !== 'undefined') {
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
      if (mimeType) {
        try {
          recorder = new MediaRecorder(stream, { mimeType });
          mediaRecorderRef.current = recorder;
          recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
          recorder.onstop = async () => {
            release();
            if (!active() || submitted) return;
            if (transcriptRef.current.trim()) { send(transcriptRef.current); return; }
            if (!chunks.length) { fail('No speech was captured. Please try again.'); return; }
            setStatus('processing');
            try {
              const audio = await new Promise((resolve, reject) => {
                const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject;
                reader.readAsDataURL(new Blob(chunks, { type: mimeType }));
              });
              if (!active()) return;
              const response = await fetch(`${API_BASE_URL}/api/assistant/voice`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ audio, format: mimeType.split(';')[0], language }), signal: AbortSignal.timeout(15000),
              });
              const result = await response.json();
              if (!active()) return;
              if (!response.ok || !result.success || !result.transcript?.trim()) throw new Error('recognition_failed');
              send(result.transcript);
            } catch {
              fail(language === 'en-IN' ? 'I could not recognize that. Please tap the microphone and say it again.' : 'பேச்சைப் புரிந்துகொள்ள முடியவில்லை. மைக்கைத் தொட்டு மீண்டும் சொல்லுங்கள்.');
            }
          };
          recorder.start(250);
        } catch { recorder = null; }
      }
    }
    if (sttSupported) {
      try {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        recognition = new SpeechRecognition();
        recognitionRef.current = recognition;
        recognition.continuous = false; recognition.interimResults = true; recognition.lang = language;
        recognition.onresult = event => {
          if (!active() || submitted) return;
          const finalResult = event.results[event.results.length - 1];
          const confidence = finalResult?.[0]?.confidence;
          if (finalResult?.isFinal && confidence > 0 && confidence < 0.6) {
            fail(language === 'en-IN' ? 'I am not sure I heard that correctly. Please say it again.' : 'பேச்சு தெளிவாகக் கேட்கவில்லை. மீண்டும் சொல்லுங்கள்.');
            return;
          }
          const transcript = Array.from(event.results).map(result => result[0].transcript).join(' ');
          transcriptRef.current = transcript;
          setLiveTranscript(transcript); setInputText(transcript);
          clearTimeout(silenceTimerRef.current);
          if (event.results[event.results.length - 1]?.isFinal) silenceTimerRef.current = setTimeout(() => send(transcript), 450);
        };
        recognition.onend = finish;
        recognition.onerror = event => {
          if (event.error === 'aborted') return;
          if (recorder?.state === 'recording' && event.error !== 'not-allowed') recorder.stop();
          else fail(language === 'en-IN' ? 'Speech recognition failed. Please check microphone permission and try again.' : 'பேச்சை அறிய முடியவில்லை. மைக் அனுமதியைச் சரிபார்த்து மீண்டும் பேசுங்கள்.');
        };
        recognition.start();
      } catch {
        if (!recorder) { fail('Speech recognition could not start. Please try again.'); return; }
      }
    } else if (!recorder) {
      fail(language === 'en-IN' ? 'This browser needs the server speech service, which is not configured yet.' : 'இந்த browser-க்கு server speech வசதி தேவை. அது இன்னும் அமைக்கப்படவில்லை.');
      return;
    }
    isContinuousActiveRef.current = continuousMode;
    setStatus('listening');
    recordingTimerRef.current = setTimeout(finish, 20000);
  }, [stopAllAudio, handleSendMessage, speakText, language, sttSupported, continuousMode]);

  // Keep startListening ref updated
  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  // Microphone toggle button
  const toggleListening = () => {
    if (status === 'listening') {
      // User tapped stop while speaking: finalize immediately
      if (liveTranscript.trim()) {
        handleSendMessage(liveTranscript.trim());
      } else {
        finishCaptureRef.current?.();
      }
    } else if (status === 'speaking') {
      // User tapped while speaking: interrupt speech
      stopAllAudio();
      setStatus('idle');
    } else {
      startListening();
    }
  };

  // Language switch handler
  const handleLanguageChange = (newLang) => {
    if (newLang === language) return;
    stopAllAudio();
    setLanguage(newLang);
    setLiveTranscript('');
    setInputText('');
    setErrorMessage(null);

    // If only initial greeting is in messages, switch to new language's greeting
    if (messages.length <= 1) {
      const newGreetingText = GREETINGS[newLang] || GREETINGS['ta-IN'];
      setMessages([{
        id: Date.now(),
        sender: 'assistant',
        text: newGreetingText,
        time: formatCurrentTime()
      }]);
      setLatestResponse(newGreetingText);
    }
  };

  // Auto-scroll transcript to bottom
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (isOpen && showHistory) {
      scrollToBottom();
    }
  }, [messages, isOpen, showHistory, scrollToBottom]);

  // Quick Voice Prompts
  const handleQuickPrompt = (promptText, targetSection = null) => {
    if (targetSection) {
      performClientAction({ type: 'navigate_to_page', targetSection });
    }
    handleSendMessage(promptText);
  };

  // Clear conversation
  const handleClearConversation = () => {
    stopAllAudio();
    conversationIdRef.current = null;
    pendingRequestRef.current = null;
    setBookingDraft(null); bookingDraftRef.current = null;
    setConfirmedResult(null);
    const resetGreeting = GREETINGS[language] || GREETINGS['ta-IN'];
    setMessages([{
      id: Date.now(),
      sender: 'assistant',
      text: resetGreeting,
      time: formatCurrentTime()
    }]);
    setLatestResponse(resetGreeting);
    setLiveTranscript('');
    setErrorMessage(null);
  };

  const currentChips = QUICK_PROMPTS[language] || QUICK_PROMPTS['ta-IN'];

  return (
    <>
      {/* 1. FLOATING ASSISTANT BUTTON (BOTTOM-RIGHT) */}
      <div className="floating-assistant-wrapper">
        <button
          type="button"
          className={`floating-assistant-btn floating-assistant-jarvis ${isOpen ? 'active-open' : ''} ${status === 'listening' ? 'is-listening' : ''} status-${status}`}
          onClick={isOpen ? handleClose : handleOpen}
          aria-label="Open MVR JARVIS Multilingual AI Voice Assistant"
          aria-expanded={isOpen}
        >
          <div className="assistant-btn-pulse"></div>
          <div className="assistant-btn-particle-ring" aria-hidden="true"></div>
          <div className="assistant-btn-icon">
            {isOpen ? (
              <IconClose size={22} />
            ) : status === 'speaking' ? (
              <IconSpeaker size={22} />
            ) : (
              <IconMicrophone size={22} />
            )}
          </div>
          {status !== 'idle' && !isOpen && (
            <div className="assistant-btn-soundwave" aria-hidden="true">
              <span className="sw-bar bar-1"></span>
              <span className="sw-bar bar-2"></span>
              <span className="sw-bar bar-3"></span>
            </div>
          )}
          <span className="assistant-btn-label-jarvis">
            <span className="jarvis-title">MVR ASSISTANT</span>
            <span className="jarvis-subtitle">Voice AI • தமிழ் & English</span>
          </span>
        </button>
      </div>

      {/* 2. GEMINI SPEECH-TO-SPEECH ASSISTANT MODAL / PANEL */}
      {isOpen && (
        <aside
          ref={panelRef}
          className="assistant-panel s2s-gemini-panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="assistant-panel-title"
        >
          {/* Header */}
          <div className="panel-header s2s-header">
            <div className="panel-header-left">
              <div className="assistant-avatar gemini-avatar">
                <IconSparkle size={15} className="avatar-icon gemini-sparkle" />
              </div>
              <div className="assistant-title-group">
                <div className="title-row">
                  <h3 id="assistant-panel-title" className="assistant-name">
                    MVR Assistant
                  </h3>
                </div>
              </div>
            </div>

            <div className="panel-header-actions">
              <button
                type="button"
                className={`header-action-btn ${showHistory ? 'active' : ''}`}
                onClick={() => setShowHistory(!showHistory)}
                title={showHistory ? 'Voice Hub' : 'Conversation History'}
                aria-label="Toggle Conversation History"
              >
                {showHistory ? <IconMicrophone size={17} /> : <IconSparkle size={17} />}
              </button>
              <button
                type="button"
                className="header-action-btn"
                onClick={handleClearConversation}
                title="Reset conversation"
                aria-label="Clear conversation"
              >
                <IconTrash size={17} />
              </button>
              <button
                type="button"
                className="header-action-btn"
                onClick={handleClose}
                title="Close (Esc)"
                aria-label="Close Assistant"
              >
                <IconClose size={20} />
              </button>
            </div>
          </div>

          {/* Language Toggle Bar: Tamil and English */}
          <div className="s2s-lang-toggle-bar">
            <span className="lang-bar-label">Language:</span>
            <button
              type="button"
              className={`s2s-lang-chip ${language === 'ta-IN' ? 'active' : ''}`}
              onClick={() => handleLanguageChange('ta-IN')}
              aria-pressed={language === 'ta-IN'}
            >
              தமிழ்
            </button>
            <button
              type="button"
              className={`s2s-lang-chip ${language === 'en-IN' ? 'active' : ''}`}
              onClick={() => handleLanguageChange('en-IN')}
              aria-pressed={language === 'en-IN'}
            >
              English
            </button>
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <div className="assistant-error-banner" role="alert">
              <IconAlertCircle size={16} />
              <span>{errorMessage}</span>
              <button
                type="button"
                className="error-dismiss-btn"
                onClick={() => setErrorMessage(null)}
              >
                &times;
              </button>
            </div>
          )}

          {/* MAIN GEMINI LIVE VOICE HUB (SPEECH-TO-SPEECH HERO) */}
          {!showHistory ? (
            <div className="gemini-live-hub">
              {/* Dynamic Gemini Voice Orb */}
              <div className="orb-wrapper">
                <button
                  type="button"
                  className={`gemini-voice-orb state-${status}`}
                  onClick={toggleListening}
                  aria-label={
                    status === 'listening'
                      ? 'Submit speech'
                      : status === 'speaking'
                        ? 'Stop speaking'
                        : language === 'en-IN'
                          ? 'Tap to speak in English'
                          : 'தமிழில் பேச தொடங்குங்கள்'
                  }
                >
                  <div className="orb-ambient-glow"></div>
                  <div className="orb-particle-ring" aria-hidden="true">
                    <span className="particle-node node-1"></span>
                    <span className="particle-node node-2"></span>
                    <span className="particle-node node-3"></span>
                    <span className="particle-node node-4"></span>
                  </div>
                  <div className="orb-pulse-ring ring-1"></div>
                  <div className="orb-pulse-ring ring-2"></div>
                  <div className="orb-pulse-ring ring-3"></div>

                  <div className="orb-core">
                    {status === 'listening' ? (
                      <div className="orb-icon-inner listening">
                        <IconMicrophone size={24} className="pulse-icon" />
                      </div>
                    ) : status === 'processing' ? (
                      <div className="orb-icon-inner processing">
                        <IconSparkle size={24} className="spin-icon" />
                      </div>
                    ) : status === 'speaking' ? (
                      <div className="orb-icon-inner speaking">
                        <IconSpeaker size={24} className="wave-icon" />
                      </div>
                    ) : (
                      <div className="orb-icon-inner idle">
                        <IconMicrophone size={24} />
                      </div>
                    )}
                  </div>
                </button>

                {/* Subtitle / Orb Action Hint */}
                <div className="orb-action-caption">
                  {status === 'idle' && (
                    <span className="caption-text">
                      {language === 'en-IN'
                        ? 'Tap to speak'
                        : 'Tap to Speak'}
                    </span>
                  )}
                  {status === 'listening' && (
                    <span className="caption-text caption-listening">
                      {language === 'en-IN'
                        ? 'Listening in English... will respond automatically'
                        : 'கேட்கிறது... பேசி முடித்ததும் தானாகப் பதிலளிக்கும்'}
                    </span>
                  )}
                  {status === 'processing' && (
                    <span className="caption-text caption-processing">
                      {language === 'en-IN' ? 'Gemini AI is thinking...' : 'Gemini AI பதிலைத் தயாரிக்கிறது...'}
                    </span>
                  )}
                  {status === 'speaking' && (
                    <span className="caption-text caption-speaking">
                      {language === 'en-IN'
                        ? 'Speaking in English • Tap to stop'
                        : 'தமிழில் பேசுகிறது • நிறுத்த ஆர்பைத் தொடவும்'}
                    </span>
                  )}
                </div>
              </div>

              {/* Dynamic Live AudioWaveform */}
              <div className="s2s-waveform-dock">
                <AudioWaveform
                  isActive={status === 'listening' || status === 'speaking'}
                  mode={status === 'speaking' ? 'speaking' : status === 'listening' ? 'listening' : 'idle'}
                />
              </div>

              {/* Live Speech Recognition & Response Display */}
              <div className="live-speech-display-card">
                {status === 'listening' ? (
                  <div className="display-box user-live-box">
                    <span className="speaker-tag user-tag">
                      {language === 'en-IN'
                        ? 'Your Speech:'
                        : 'உங்கள் பேச்சு:'}
                    </span>
                    <p className="speech-quote">
                      {liveTranscript || (
                        language === 'en-IN'
                          ? 'Speak now in English... words will appear here.'
                          : 'பேசுங்கள்... உங்கள் வார்த்தைகள் இங்கு தோன்றும்.'
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="display-box assistant-box">
                    <div className="assistant-box-header">
                      <span className="speaker-tag gemini-tag-sm">
                        {language === 'en-IN'
                          ? 'MVR Assistant:'
                          : 'MVR Assistant:'}
                      </span>
                      <button
                        type="button"
                        className="btn-stop-audio-sm"
                        aria-label="Repeat last response"
                        onClick={() => speakText(latestResponse || GREETINGS[language], language)}
                      >
                        <IconSpeaker size={13} />
                        <span>{language === 'en-IN' ? 'Repeat' : 'மீண்டும்'}</span>
                      </button>
                      {status === 'speaking' && (
                        <button
                          type="button"
                          className="btn-stop-audio-sm"
                          onClick={stopAllAudio}
                          title="Stop voice playback"
                        >
                          <IconSpeakerMute size={13} />
                          <span>Stop</span>
                        </button>
                      )}
                    </div>
                    <p className="speech-quote">
                      {latestResponse || (GREETINGS[language] || GREETINGS['ta-IN'])}
                    </p>
                  </div>
                )}

                {/* Active Dynamic Voice Booking Summary & Slot Selection Card */}
                {bookingDraft && !confirmedResult && (
                  bookingDraft.eventDate ||
                  bookingDraft.serviceType ||
                  bookingDraft.organizerName ||
                  bookingDraft.organization ||
                  bookingDraft.city ||
                  bookingDraft.email ||
                  bookingDraft.phone ||
                  (bookingDraft.suggestedAlternatives?.length > 0)
                ) && (
                    <div className="voice-booking-draft-card" role="region" aria-label="Voice booking summary">
                      <div className="voice-booking-draft-header">
                        <strong className="voice-booking-draft-title">
                          {bookingDraft.awaitingConfirmation
                            ? (language === 'en-IN' ? '📋 Booking Summary — Confirm to Submit' : '📋 முன்பதிவு சுருக்கம் — உறுதிப்படுத்தவும்')
                            : (language === 'en-IN' ? '✍️ Voice Booking in Progress' : '✍️ குரல் முன்பதிவு நடைமுறையில்')}
                        </strong>
                        <span className={`voice-booking-stage-badge ${bookingDraft.awaitingConfirmation ? 'ready' : ''}`}>
                          {bookingDraft.awaitingConfirmation
                            ? (language === 'en-IN' ? 'Awaiting Confirmation' : 'உறுதிப்படுத்தல் தேவை')
                            : (language === 'en-IN' ? 'Collecting Details' : 'விவரங்கள் பெறப்படுகின்றன')}
                        </span>
                      </div>

                      <div className="voice-booking-draft-grid">
                        {(bookingDraft.displayDate || bookingDraft.eventDate) && (
                          <span>📅 <strong>{bookingDraft.displayDate || bookingDraft.eventDate}</strong></span>
                        )}
                        {bookingDraft.serviceType && (
                          <span>🎯 {bookingDraft.serviceType}</span>
                        )}
                        {(bookingDraft.matchedDbSlotTime || bookingDraft.preferredSlot) && (
                          <span>⏰ {bookingDraft.matchedDbSlotTime || bookingDraft.preferredSlot}</span>
                        )}
                        {bookingDraft.eventFormat && (
                          <span>🧭 {bookingDraft.eventFormat}</span>
                        )}
                        {bookingDraft.audienceSize && (
                          <span>👥 {bookingDraft.audienceSize}</span>
                        )}
                        {bookingDraft.organizerName && (
                          <span>👤 {bookingDraft.organizerName}</span>
                        )}
                        {bookingDraft.organization && (
                          <span>🏢 {bookingDraft.organization}</span>
                        )}
                        {bookingDraft.city && (
                          <span>📍 {bookingDraft.city}</span>
                        )}
                        {bookingDraft.phone && (
                          <span>📞 {bookingDraft.phone}</span>
                        )}
                        {bookingDraft.email && (
                          <span>✉️ {bookingDraft.email}</span>
                        )}
                        <span className="voice-booking-price-tag">
                          💰 {language === 'en-IN' ? 'Applicable Price: ₹0 (Free Request)' : 'கட்டணம்: ₹0 (இலவச கோரிக்கை)'}
                        </span>
                      </div>

                      {!bookingDraft.awaitingConfirmation && Array.isArray(bookingDraft.missingFields) && bookingDraft.missingFields.length > 0 && (
                        <div className="voice-booking-missing-row">
                          <span className="voice-booking-missing-label">
                            {language === 'en-IN' ? 'Still needed:' : 'தேவையான விவரங்கள்:'}
                          </span>
                          <span className="voice-booking-missing-list">
                            {bookingDraft.missingFields.map((fieldKey) => ({
                              eventDate: language === 'en-IN' ? 'Event Date' : 'தேதி',
                              serviceType: language === 'en-IN' ? 'Service' : 'சேவை',
                              preferredSlot: language === 'en-IN' ? 'Time Slot' : 'நேரம்',
                              eventFormat: language === 'en-IN' ? 'Format' : 'நிகழ்வு முறை',
                              audienceSize: language === 'en-IN' ? 'Audience Size' : 'பார்வையாளர்கள்',
                              organizerName: language === 'en-IN' ? 'Organizer Name' : 'ஏற்பாட்டாளர் பெயர்',
                              email: language === 'en-IN' ? 'Email' : 'மின்னஞ்சல்',
                              phone: language === 'en-IN' ? 'Phone' : 'தொலைபேசி',
                              organization: language === 'en-IN' ? 'Organization' : 'நிறுவனம்',
                              city: language === 'en-IN' ? 'City / Venue' : 'நகரம் / இடம்'
                            }[fieldKey] || fieldKey)).join(', ')}
                          </span>
                        </div>
                      )}

                      {Array.isArray(bookingDraft.suggestedAlternatives) && bookingDraft.suggestedAlternatives.length > 0 && (
                        <div className="voice-booking-alts-wrapper">
                          <div className="voice-booking-alts-label">
                            {language === 'en-IN' ? 'Available Alternative Slots (tap to select):' : 'கிடைக்கும் மாற்று நேரங்கள் (தேர்வு செய்ய தட்டவும்):'}
                          </div>
                          <div className="booking-alt-pills">
                            {bookingDraft.suggestedAlternatives.map((alt, idx) => {
                              const altDate = alt.slot_date ? String(alt.slot_date).split('T')[0] : null;
                              const rawSlot = alt.label || alt.slot_time || '';
                              const slotText = rawSlot.replace(/\s*\([^)]*\)/g, '').replace(/\s*[-–—]\s*\d{1,2}:\d{2}.*$/i, '').trim() || (alt.slot_time && (alt.slot_time.includes('10:00') ? 'First Slot' : 'Second Slot')) || 'Slot';
                              const altPrompt = altDate ? `${altDate} ${slotText}` : slotText;
                              return (
                                <button
                                  key={`${altDate || 'same'}-${alt.slot_time}-${idx}`}
                                  type="button"
                                  className="booking-alt-pill"
                                  disabled={isLoading}
                                  onClick={() => handleSendMessage(altPrompt)}
                                >
                                  {altDate ? `${altDate} • ` : ''}{slotText}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {bookingDraft.awaitingConfirmation ? (
                        <div className="booking-action-row">
                          <button
                            type="button"
                            className="btn-confirm-voice"
                            disabled={isLoading}
                            onClick={() =>
                              handleSendMessage(
                                language === 'en-IN' ? 'Yes, confirm booking' : 'ஆம், முன்பதிவை உறுதி செய்யவும்',
                                { action: 'confirmBooking', actionArgs: {} }
                              )
                            }
                          >
                            ✅ {language === 'en-IN' ? 'Confirm Booking (₹0)' : 'உறுதி செய் (₹0)'}
                          </button>
                          <button
                            type="button"
                            className="btn-edit-voice"
                            disabled={isLoading}
                            onClick={() => {
                              if (startListeningRef.current) {
                                startListeningRef.current();
                              }
                            }}
                          >
                            🎤 {language === 'en-IN' ? 'Edit by Voice' : 'குரலில் திருத்து'}
                          </button>
                          <button
                            type="button"
                            className="btn-cancel-voice"
                            disabled={isLoading}
                            onClick={() =>
                              handleSendMessage(
                                language === 'en-IN' ? 'Cancel booking' : 'முன்பதிவை ரத்து செய்',
                                { action: 'cancelBooking', actionArgs: {} }
                              )
                            }
                          >
                            ✕ {language === 'en-IN' ? 'Cancel' : 'ரத்து'}
                          </button>
                        </div>
                      ) : (
                        <div className="booking-action-row compact">
                          <button
                            type="button"
                            className="btn-edit-voice"
                            disabled={isLoading}
                            onClick={() => {
                              if (startListeningRef.current) {
                                startListeningRef.current();
                              }
                            }}
                          >
                            🎤 {language === 'en-IN' ? 'Answer by Voice' : 'குரலில் பதில் சொல்ல'}
                          </button>
                          <button
                            type="button"
                            className="btn-cancel-voice"
                            disabled={isLoading}
                            onClick={() =>
                              handleSendMessage(
                                language === 'en-IN' ? 'Cancel booking' : 'முன்பதிவை ரத்து செய்',
                                { action: 'cancelBooking', actionArgs: {} }
                              )
                            }
                          >
                            ✕ {language === 'en-IN' ? 'Cancel' : 'ரத்து'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                {/* Confirmed Booking Receipt & Real Email Delivery Status Card */}
                {confirmedResult && (
                  <div className="voice-booking-confirmed-card" role="status" aria-live="polite">
                    <div className="voice-booking-confirmed-header">
                      <div>
                        <strong className="voice-booking-confirmed-title">
                          {confirmedResult.duplicate
                            ? (language === 'en-IN' ? '✅ Booking Already Confirmed' : '✅ முன்பதிவு ஏற்கனவே உறுதி செய்யப்பட்டது')
                            : (language === 'en-IN' ? '✅ Booking Confirmed' : '✅ முன்பதிவு உறுதி செய்யப்பட்டது')}
                        </strong>
                      </div>
                      <button
                        type="button"
                        className="voice-booking-receipt-dismiss"
                        aria-label="Close booking receipt"
                        onClick={() => setConfirmedResult(null)}
                      >
                        ✕
                      </button>
                    </div>

                    {confirmedResult.booking && (
                      <div className="voice-booking-draft-grid">
                        {(confirmedResult.booking.event_date || confirmedResult.booking.eventDate) && (
                          <span>📅 <strong>{String(confirmedResult.booking.event_date || confirmedResult.booking.eventDate).split('T')[0]}</strong></span>
                        )}
                        {(confirmedResult.booking.service_type || confirmedResult.booking.serviceType) && (
                          <span>🎯 {confirmedResult.booking.service_type || confirmedResult.booking.serviceType}</span>
                        )}
                        {(confirmedResult.booking.preferred_slot || confirmedResult.booking.preferredSlot) && (
                          <span>⏰ {confirmedResult.booking.preferred_slot || confirmedResult.booking.preferredSlot}</span>
                        )}
                        {(confirmedResult.booking.organizer_name || confirmedResult.booking.organizerName) && (
                          <span>👤 {confirmedResult.booking.organizer_name || confirmedResult.booking.organizerName}</span>
                        )}
                        {(confirmedResult.booking.organization || confirmedResult.booking.city) && (
                          <span>📍 {[confirmedResult.booking.organization, confirmedResult.booking.city].filter(Boolean).join(', ')}</span>
                        )}
                        <span className="voice-booking-price-tag">
                          💰 {language === 'en-IN' ? `Applicable Price: ₹${confirmedResult.applicablePriceInr ?? 0}` : `கட்டணம்: ₹${confirmedResult.applicablePriceInr ?? 0}`}
                        </span>
                      </div>
                    )}

                    {confirmedResult.emailDelivery && (
                      <div className={`voice-booking-email-status ${confirmedResult.emailDelivery.sent ? 'sent' : confirmedResult.emailDelivery.status === 'failed' ? 'failed' : 'info'}`}>
                        {confirmedResult.emailDelivery.sent
                          ? (language === 'en-IN'
                            ? `📧 Confirmation email sent to ${confirmedResult.emailDelivery.recipient}`
                            : `📧 உறுதிப்படுத்தல் மின்னஞ்சல் ${confirmedResult.emailDelivery.recipient}-க்கு அனுப்பப்பட்டது`)
                          : confirmedResult.emailDelivery.status === 'failed'
                            ? (language === 'en-IN'
                              ? `⚠️ Confirmation email failed (${confirmedResult.emailDelivery.error || 'SMTP error'}). Reference saved.`
                              : `⚠️ மின்னஞ்சல் அனுப்புவதில் சிக்கல் (${confirmedResult.emailDelivery.error || 'SMTP பிழை'}). முன்பதிவு சேமிக்கப்பட்டது.`)
                            : confirmedResult.emailDelivery.status === 'skipped_duplicate'
                              ? (language === 'en-IN'
                                ? 'ℹ️ Already confirmed earlier; duplicate email skipped.'
                                : 'ℹ️ ஏற்கனவே உறுதி செய்யப்பட்டதால் நகல் மின்னஞ்சல் தவிர்க்கப்பட்டது.')
                              : (confirmedResult.emailDelivery.message || 'ℹ️ Confirmation saved in database.')}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Voice Quick Actions (Adapts to English & Tamil) */}
              <div className="tamil-quick-chips-wrapper">
                <span className="chips-label">
                  {language === 'en-IN'
                    ? 'Quick Prompts (English):'
                    : 'தமிழில் கேட்கலாம்:'}
                </span>
                <div className="tamil-chips-row">
                  {currentChips.map((chip, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="tamil-prompt-chip"
                      onClick={() => handleQuickPrompt(chip.prompt, chip.section)}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            /* CONVERSATION TRANSCRIPT DRAWER */
            <div className="transcript-scroll-area">
              <div className="transcript-header-info">
                <span>
                  Conversation History • {language === 'en-IN' ? 'English' : 'தமிழ்'}
                </span>
              </div>
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`transcript-message ${msg.sender === 'user' ? 'message-user' : 'message-assistant'}`}
                >
                  {msg.sender === 'assistant' && (
                    <div className="assistant-bubble-avatar">
                      <IconSparkle size={14} />
                    </div>
                  )}

                  <div className="message-bubble-content">
                    <p className="message-text">{msg.text}</p>
                    {msg.isGemini && (
                      <div className="gemini-powered-pill">
                        <IconSparkle size={12} />
                        <span>Google Gemini AI ({language === 'en-IN' ? 'English' : 'Tamil'})</span>
                      </div>
                    )}
                    {msg.sender === 'assistant' && ttsSupported && (
                      <div className="message-audio-controls">
                        <button
                          type="button"
                          className="btn-replay-audio"
                          onClick={() => speakText(msg.text, language)}
                          title="Listen again"
                        >
                          <IconSpeaker size={14} />
                          <span>Play</span>
                        </button>
                      </div>
                    )}
                    <span className="message-timestamp">{msg.time}</span>
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
          )}

          {/* Active speaking stop banner */}
          {status === 'speaking' && (
            <div className="panel-footer-controls">
              <div className="active-speech-banner">
                <span>
                  {language === 'en-IN'
                    ? 'Speaking voice response...'
                    : 'தமிழில் குரல் ஒலிக்கிறது...'}
                </span>
                <button
                  type="button"
                  className="btn-stop-speech"
                  onClick={stopAllAudio}
                >
                  <IconSpeakerMute size={14} />
                  <span>Stop Speaking</span>
                </button>
              </div>
            </div>
          )}
        </aside>
      )}
    </>
  );
};
