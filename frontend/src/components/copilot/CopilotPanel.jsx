import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { applicationsApi, copilotApi, documentsApi } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import {
  createVoiceRecorder,
  formatRecordingTime,
  isVoiceRecordingSupported,
  MAX_VOICE_SECONDS,
} from '../../utils/audioRecorder.js';
import { ErrorBanner } from '../common/EmptyState.jsx';
import { GlowCard } from '../common/GlowCard.jsx';
import { StatusBadge } from '../common/StatusBadge.jsx';
import { CopilotMessageContent } from './CopilotMessageContent.jsx';

const MAX_MESSAGE_CHARS = 2000;
const MAX_JD_CHARS = 6000;
const MAX_HISTORY_TURNS = 6;

const VOICE_LANGUAGE_OPTIONS = [
  { value: 'en-IN', label: 'English (IN)' },
  { value: 'indic-auto', label: 'Auto (Indic / EN)' },
  { value: 'hi-IN', label: 'Hindi' },
  { value: 'ta-IN', label: 'Tamil' },
  { value: 'te-IN', label: 'Telugu' },
  { value: 'kn-IN', label: 'Kannada' },
  { value: 'ml-IN', label: 'Malayalam' },
  { value: 'mr-IN', label: 'Marathi' },
  { value: 'bn-IN', label: 'Bengali' },
  { value: 'gu-IN', label: 'Gujarati' },
  { value: 'pa-IN', label: 'Punjabi' },
];

function buildSessionStorageKey(userId) {
  return userId ? `jobtrack_copilot_messages_${userId}` : 'jobtrack_copilot_messages';
}

function loadSessionMessages(storageKey) {
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          (item.role === 'user' || item.role === 'assistant') &&
          typeof item.content === 'string' &&
          item.content.trim().length > 0
      )
      .map((item, idx) => ({
        ...item,
        id: item.id || `session-${idx}`,
      }));
  } catch {
    return [];
  }
}

function saveSessionMessages(storageKey, messages) {
  try {
    if (!messages || messages.length === 0) {
      window.sessionStorage.removeItem(storageKey);
    } else {
      window.sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-24)));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function formatCopilotError(err) {
  if (!err || !err.status) {
    return 'Unable to reach Job Track Pro right now. Check your network connection and try again.';
  }
  switch (err.status) {
    case 401:
      return 'Your session has expired. Please sign in again to continue.';
    case 404:
      return 'The selected application or document could not be found in your account.';
    case 422:
      return err.message || 'The selected document or request could not be processed.';
    case 429:
      return 'You have reached the AI request rate limit. Please wait a moment and try again.';
    case 503:
      return 'AI Career Copilot is currently unavailable because the server AI provider is not configured.';
    case 504:
      return 'The AI request timed out. Please try again.';
    case 502:
      return 'The AI provider encountered an upstream error. Please try again shortly.';
    default:
      return err.message || 'Unable to generate a response right now. Please try again.';
  }
}

function formatVoiceError(err) {
  if (!err) {
    return 'Unable to transcribe audio right now. You can type your question normally.';
  }
  if (!err.status) {
    return err.message || 'Unable to reach Speech-to-Text service. Check your connection.';
  }
  switch (err.status) {
    case 401:
      return 'Your session has expired. Please sign in again to use voice input.';
    case 429:
      return 'Voice transcription rate limit reached. Please wait a moment before trying again.';
    case 503:
      return 'Voice transcription is unavailable because Gnani Speech-to-Text is not configured on the server.';
    case 504:
      return 'Voice transcription timed out. Try recording a shorter question.';
    case 502:
      return 'Gnani Speech-to-Text encountered an upstream error. Please try again.';
    default:
      return err.message || 'Unable to transcribe audio right now. You can continue typing.';
  }
}

export function CopilotPanel({
  initialApplicationId = null,
  initialDocumentId = null,
  initialJobDescription = '',
  initialPrompt = '',
}) {
  const { user } = useAuth();
  const toast = useToast();
  const storageKey = useMemo(() => buildSessionStorageKey(user?.id), [user?.id]);

  const [messages, setMessages] = useState(() => loadSessionMessages(storageKey));
  const [input, setInput] = useState(() => initialPrompt || '');
  const [validationError, setValidationError] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [lastFailedRequest, setLastFailedRequest] = useState(null);

  const [voiceStatus, setVoiceStatus] = useState('idle'); // 'idle' | 'recording' | 'transcribing'
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceLanguage, setVoiceLanguage] = useState('en-IN');
  const [voiceError, setVoiceError] = useState('');

  const [suggestions, setSuggestions] = useState([]);
  const [loadingContext, setLoadingContext] = useState(true);
  const [contextError, setContextError] = useState('');
  const [applications, setApplications] = useState([]);
  const [documents, setDocuments] = useState([]);

  const [focusApplicationId, setFocusApplicationId] = useState(() =>
    initialApplicationId ? String(initialApplicationId) : ''
  );
  const [documentId, setDocumentId] = useState(() =>
    initialDocumentId ? String(initialDocumentId) : ''
  );
  const [jobDescription, setJobDescription] = useState(() => initialJobDescription || '');
  const [showJdInput, setShowJdInput] = useState(() => Boolean(initialJobDescription));
  const [activeModel, setActiveModel] = useState('gemini-3.5-flash-lite');

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const recorderRef = useRef(null);
  const voiceMountedRef = useRef(true);

  useEffect(() => {
    if (initialApplicationId) {
      setFocusApplicationId(String(initialApplicationId));
    }
  }, [initialApplicationId]);

  useEffect(() => {
    if (initialDocumentId) {
      setDocumentId(String(initialDocumentId));
    }
  }, [initialDocumentId]);

  useEffect(() => {
    if (initialJobDescription) {
      setJobDescription(initialJobDescription);
      setShowJdInput(true);
    }
  }, [initialJobDescription]);

  useEffect(() => {
    if (initialPrompt) {
      setInput(initialPrompt);
    }
  }, [initialPrompt]);

  useEffect(() => {
    saveSessionMessages(storageKey, messages);
  }, [storageKey, messages]);

  useEffect(() => {
    voiceMountedRef.current = true;
    return () => {
      voiceMountedRef.current = false;
      recorderRef.current?.cancel?.();
      recorderRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (messages.length > 0 || sending) {
      messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, sending]);

  const loadCopilotData = useCallback(async () => {
    setLoadingContext(true);
    setContextError('');
    try {
      const [sugRes, appsRes, docsRes] = await Promise.all([
        copilotApi.suggestions(),
        applicationsApi.list({ limit: 50, sort_by: 'updated_at', sort_order: 'desc' }),
        documentsApi.list(),
      ]);
      setSuggestions(Array.isArray(sugRes?.suggestions) ? sugRes.suggestions : []);
      setApplications(Array.isArray(appsRes?.applications) ? appsRes.applications : []);
      setDocuments(Array.isArray(docsRes?.documents) ? docsRes.documents : []);
    } catch (err) {
      setContextError(formatCopilotError(err));
    } finally {
      setLoadingContext(false);
    }
  }, []);

  useEffect(() => {
    loadCopilotData();
  }, [loadCopilotData]);

  const selectedApplication = useMemo(
    () => applications.find((app) => String(app.id) === String(focusApplicationId)) || null,
    [applications, focusApplicationId]
  );

  const sendPrompt = async (rawPrompt, { retryMessages = null } = {}) => {
    const trimmed = String(rawPrompt || '').trim();
    if (!trimmed) {
      setValidationError('Please enter a question or pick a starter prompt.');
      return;
    }
    if (trimmed.length > MAX_MESSAGE_CHARS) {
      setValidationError(`Message must be ${MAX_MESSAGE_CHARS} characters or fewer.`);
      return;
    }
    if (jobDescription.trim().length > MAX_JD_CHARS) {
      setValidationError(`Job description must be ${MAX_JD_CHARS} characters or fewer.`);
      return;
    }

    setValidationError('');
    setChatError('');

    const priorMessages = retryMessages ?? messages;
    const boundedHistory = priorMessages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-MAX_HISTORY_TURNS)
      .map((m) => ({
        role: m.role,
        content: String(m.content || '').trim().slice(0, MAX_MESSAGE_CHARS),
      }))
      .filter((m) => m.content.length > 0);

    const userTurn = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    if (!retryMessages) {
      setMessages((prev) => [...prev, userTurn]);
      setInput('');
    }

    setSending(true);
    setLastFailedRequest(null);

    const payload = {
      message: trimmed,
      history: boundedHistory,
    };
    if (focusApplicationId) {
      payload.focusApplicationId = Number(focusApplicationId);
    }
    if (documentId) {
      payload.documentId = Number(documentId);
    }
    if (jobDescription.trim()) {
      payload.jobDescription = jobDescription.trim();
    }

    try {
      const res = await copilotApi.chat(payload);
      if (res?.model) {
        setActiveModel(res.model);
      }
      if (Array.isArray(res?.suggestions) && res.suggestions.length > 0) {
        setSuggestions(res.suggestions);
      }
      const assistantTurn = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: res?.reply || '',
        model: res?.model || activeModel,
        contextSummary: res?.contextSummary || null,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantTurn]);
    } catch (err) {
      const friendly = formatCopilotError(err);
      setChatError(friendly);
      setLastFailedRequest({
        prompt: trimmed,
        priorMessages,
      });
      toast.error('Career Copilot error', friendly);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (sending) return;
    sendPrompt(input);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!sending) {
        sendPrompt(input);
      }
    }
  };

  const handleClearConversation = () => {
    recorderRef.current?.cancel?.();
    recorderRef.current = null;
    setVoiceStatus('idle');
    setRecordingSeconds(0);
    setVoiceError('');
    setMessages([]);
    setChatError('');
    setValidationError('');
    setLastFailedRequest(null);
    saveSessionMessages(storageKey, []);
    toast.info('Conversation cleared');
  };

  const transcribeRecordingResult = useCallback(
    async (recordingResult) => {
      if (!recordingResult || !recordingResult.blob || recordingResult.blob.size === 0) {
        if (voiceMountedRef.current) {
          setVoiceStatus('idle');
          setRecordingSeconds(0);
          setVoiceError('No audio was captured. Please try speaking again.');
        }
        return;
      }

      setVoiceStatus('transcribing');
      setVoiceError('');

      try {
        const res = await copilotApi.transcribe({
          audioBlob: recordingResult.blob,
          filename: recordingResult.filename || 'voice-query.wav',
          languageCode: voiceLanguage,
          durationSeconds: recordingResult.durationSeconds,
        });
        const transcriptText = String(res?.transcript || '').trim();
        if (!voiceMountedRef.current) return;

        if (!transcriptText) {
          setVoiceError('No speech was detected. Please try again or type your message.');
          return;
        }

        setInput((prev) => {
          const existing = String(prev || '');
          const separator = existing.length > 0 && !/\s$/.test(existing) ? ' ' : '';
          const combined = `${existing}${separator}${transcriptText}`;
          return combined.slice(0, MAX_MESSAGE_CHARS);
        });
        setValidationError('');
        toast.success('Voice transcribed — review and edit before sending');
        setTimeout(() => {
          inputRef.current?.focus?.();
        }, 0);
      } catch (err) {
        if (!voiceMountedRef.current) return;
        const friendly = formatVoiceError(err);
        setVoiceError(friendly);
        toast.error('Voice transcription error', friendly);
      } finally {
        if (voiceMountedRef.current) {
          setVoiceStatus('idle');
          setRecordingSeconds(0);
        }
      }
    },
    [toast, voiceLanguage]
  );

  const handleStartVoice = async () => {
    if (sending || voiceStatus !== 'idle') return;
    setVoiceError('');
    setValidationError('');

    if (!isVoiceRecordingSupported()) {
      const msg =
        'Voice recording is not supported in this browser. Please type your question or try Chrome, Edge, or Firefox.';
      setVoiceError(msg);
      toast.error('Voice input unavailable', msg);
      return;
    }

    const recorder = createVoiceRecorder({
      maxDurationSeconds: MAX_VOICE_SECONDS,
      onTick: (secs) => {
        if (voiceMountedRef.current) {
          setRecordingSeconds(secs);
        }
      },
      onMaxDuration: (result) => {
        recorderRef.current = null;
        if (voiceMountedRef.current) {
          toast.info('30-second voice limit reached', 'Transcribing your recording...');
          transcribeRecordingResult(result);
        }
      },
    });

    recorderRef.current = recorder;

    try {
      await recorder.start();
      if (!voiceMountedRef.current) {
        recorder.cancel();
        return;
      }
      setRecordingSeconds(0);
      setVoiceStatus('recording');
    } catch (err) {
      recorderRef.current = null;
      const friendly = formatVoiceError(err);
      if (voiceMountedRef.current) {
        setVoiceStatus('idle');
        setRecordingSeconds(0);
        setVoiceError(friendly);
        toast.error('Microphone error', friendly);
      }
    }
  };

  const handleStopAndTranscribe = async () => {
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (!recorder || voiceStatus !== 'recording') return;
    const result = recorder.stop();
    await transcribeRecordingResult(result);
  };

  const handleCancelVoice = () => {
    const recorder = recorderRef.current;
    recorderRef.current = null;
    recorder?.cancel?.();
    setVoiceStatus('idle');
    setRecordingSeconds(0);
    setVoiceError('');
    toast.info('Voice recording cancelled');
  };

  const handleRetry = () => {
    if (!lastFailedRequest || sending) return;
    sendPrompt(lastFailedRequest.prompt, {
      retryMessages: lastFailedRequest.priorMessages,
    });
  };

  return (
    <div className="jt-copilot-workspace">
      <GlowCard as="section" tilt={false} className="card jt-copilot-header-card">
        <div className="jt-copilot-header-row">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="page-title">Career Copilot</h1>
              <span className="jt-copilot-badge" title={`Powered by Google Gemini (${activeModel})`}>
                <span className="jt-copilot-badge-dot" aria-hidden="true" />
                Gemini-powered · {activeModel}
              </span>
            </div>
            <p className="page-subtitle">
              Your intelligent career companion grounded in your real Job Track Pro pipeline.
            </p>
          </div>

          <div className="page-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleClearConversation}
              disabled={messages.length === 0 && !chatError}
            >
              Clear Conversation
            </button>
          </div>
        </div>
      </GlowCard>

      <ErrorBanner message={contextError} onRetry={loadCopilotData} />

      <div className="jt-copilot-grid">
        <aside className="jt-copilot-sidebar" aria-label="Career context controls">
          <GlowCard as="section" tilt={false} delayIndex={1} className="card jt-copilot-context-card">
            <div className="card-header" style={{ marginBottom: 'var(--space-3)' }}>
              <div>
                <h2 className="card-title">Career Context</h2>
                <p className="card-subtitle">
                  Only your own tracked records are sent to Gemini.
                </p>
              </div>
            </div>

            {!loadingContext && applications.length === 0 ? (
              <div className="jt-copilot-empty-notice mb-4" role="status">
                <strong>No tracked applications yet</strong>
                <p className="text-xs text-secondary mt-1">
                  You can still ask strategy or interview prep questions, or add an application for
                  pipeline-specific advice.
                </p>
                <Link to="/applications?new=1" className="btn btn-secondary btn-sm mt-2">
                  + Add First Application
                </Link>
              </div>
            ) : null}

            <div className="form-stack">
              <div className="form-group">
                <label htmlFor="copilot-application-select" className="label">
                  Target Application (Optional)
                </label>
                <select
                  id="copilot-application-select"
                  className="select"
                  value={focusApplicationId}
                  onChange={(e) => setFocusApplicationId(e.target.value)}
                  disabled={loadingContext || sending}
                >
                  <option value="">All tracked applications ({applications.length})</option>
                  {applications.map((app) => (
                    <option key={app.id} value={String(app.id)}>
                      {app.role_title} — {app.company} ({app.status})
                    </option>
                  ))}
                </select>
                {selectedApplication ? (
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <StatusBadge status={selectedApplication.status} />
                    <span className="text-xs text-muted">{selectedApplication.work_mode}</span>
                  </div>
                ) : null}
              </div>

              <div className="form-group">
                <label htmlFor="copilot-document-select" className="label">
                  Resume / Document Context (Optional)
                </label>
                <select
                  id="copilot-document-select"
                  className="select"
                  value={documentId}
                  onChange={(e) => setDocumentId(e.target.value)}
                  disabled={loadingContext || sending}
                >
                  <option value="">Default resume (if uploaded)</option>
                  {documents.map((doc) => {
                    const ext = String(doc.latestVersion?.original_filename || '').split('.').pop()?.toUpperCase();
                    const typeLabel = ext || (doc.document_type === 'resume' ? 'Resume' : 'Cover Letter');
                    return (
                      <option key={doc.id} value={String(doc.id)}>
                        {doc.name} (v{doc.current_version} · {typeLabel})
                      </option>
                    );
                  })}
                </select>
                <span className="form-hint">
                  Supports text extraction from PDF, DOCX, TXT, and MD documents for resume-to-JD
                  analysis.
                </span>
              </div>

              <div className="form-group">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="copilot-jd-input" className="label" style={{ marginBottom: 0 }}>
                    Target Job Description (Optional)
                  </label>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setShowJdInput((prev) => !prev)}
                    aria-expanded={showJdInput}
                  >
                    {showJdInput ? 'Hide' : jobDescription ? 'Edit JD' : '+ Paste JD'}
                  </button>
                </div>

                {showJdInput ? (
                  <>
                    <textarea
                      id="copilot-jd-input"
                      className="textarea"
                      rows={5}
                      maxLength={MAX_JD_CHARS}
                      placeholder="Paste a role description to get tailored resume keyword & interview prep guidance..."
                      value={jobDescription}
                      onChange={(e) => setJobDescription(e.target.value)}
                      disabled={sending}
                    />
                    <span className="form-hint mono text-right">
                      {jobDescription.length} / {MAX_JD_CHARS}
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          </GlowCard>

          <GlowCard as="section" tilt={false} delayIndex={2} className="card jt-copilot-prompts-card">
            <h2 className="card-title mb-2">Starter Prompts</h2>
            <p className="card-subtitle mb-3">
              Contextual suggestions from your tracked job search
            </p>
            {loadingContext ? (
              <p className="text-xs text-muted">Loading suggestions...</p>
            ) : suggestions.length === 0 ? (
              <p className="text-xs text-muted">Ask any career question to get started.</p>
            ) : (
              <div className="jt-copilot-chips" role="group" aria-label="Suggested starter questions">
                {suggestions.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="jt-copilot-chip"
                    disabled={sending}
                    onClick={() => sendPrompt(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
          </GlowCard>
        </aside>

        <GlowCard as="section" tilt={false} delayIndex={1} className="card jt-copilot-chat-card">
          <div
            className="jt-copilot-messages"
            role="log"
            aria-live="polite"
            aria-label="Career Copilot conversation"
          >
            {messages.length === 0 && !sending ? (
              <div className="jt-copilot-welcome">
                <div className="jt-copilot-welcome-orb" aria-hidden="true">
                  <span className="jt-copilot-welcome-core">AI</span>
                </div>
                <h2 className="jt-copilot-welcome-title">Ask your Career Copilot</h2>
                <p className="jt-copilot-welcome-copy">
                  Analyze your response and interview conversion rates, identify stale applications
                  to follow up on, practice interview questions, or draft outreach emails you can
                  copy and review.
                </p>
                {suggestions.length > 0 ? (
                  <div className="jt-copilot-welcome-actions">
                    {suggestions.slice(0, 3).map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        className="jt-copilot-chip"
                        disabled={sending}
                        onClick={() => sendPrompt(prompt)}
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              messages.map((msg, idx) => (
                <article
                  key={msg.id || `msg-${idx}`}
                  className={`jt-copilot-bubble jt-copilot-bubble--${msg.role}`}
                >
                  <div className="jt-copilot-bubble-meta">
                    <span className="font-semibold">
                      {msg.role === 'user' ? user?.name || 'You' : 'Career Copilot'}
                    </span>
                    {msg.role === 'assistant' && msg.contextSummary ? (
                      <span className="text-xs text-muted">
                        Grounded in {msg.contextSummary.applicationsTotal} app
                        {msg.contextSummary.applicationsTotal === 1 ? '' : 's'}
                      </span>
                    ) : null}
                  </div>
                  {msg.role === 'user' ? (
                    <p className="jt-copilot-user-text">{msg.content}</p>
                  ) : (
                    <CopilotMessageContent content={msg.content} />
                  )}
                </article>
              ))
            )}

            {sending ? (
              <div className="jt-copilot-bubble jt-copilot-bubble--assistant jt-copilot-thinking" role="status">
                <div className="jt-copilot-thinking-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <span className="text-sm text-secondary">
                  Reviewing your tracked pipeline and preparing response...
                </span>
              </div>
            ) : null}

            <div ref={messagesEndRef} />
          </div>

          {chatError ? (
            <div className="alert alert-error justify-between items-center mt-3" role="alert">
              <span>{chatError}</span>
              {lastFailedRequest ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleRetry}
                  disabled={sending}
                >
                  Retry
                </button>
              ) : null}
            </div>
          ) : null}

          <form className="jt-copilot-composer" onSubmit={handleSubmit} noValidate>
            {voiceStatus !== 'idle' ? (
              <div
                className={`jt-voice-bar jt-voice-bar--${voiceStatus}`}
                role="status"
                aria-live="polite"
              >
                <div className="jt-voice-status-group">
                  <span className="jt-voice-indicator" aria-hidden="true" />
                  <div className="jt-voice-meta">
                    <span className="jt-voice-label">
                      {voiceStatus === 'recording'
                        ? 'Listening via microphone...'
                        : 'Transcribing with Gnani Speech-to-Text...'}
                    </span>
                    <span className="jt-voice-timer mono">
                      {formatRecordingTime(recordingSeconds)} / {formatRecordingTime(MAX_VOICE_SECONDS)}
                    </span>
                  </div>
                </div>
                <div className="jt-voice-actions">
                  {voiceStatus === 'recording' ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={handleStopAndTranscribe}
                      >
                        Stop &amp; Transcribe
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={handleCancelVoice}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <span className="text-xs text-secondary">Processing audio in memory...</span>
                  )}
                </div>
              </div>
            ) : null}

            {voiceError ? (
              <div className="alert alert-error justify-between items-center" role="alert">
                <span>{voiceError}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setVoiceError('')}
                >
                  Dismiss
                </button>
              </div>
            ) : null}

            <label htmlFor="copilot-message-input" className="sr-only">
              Ask Career Copilot
            </label>
            <textarea
              ref={inputRef}
              id="copilot-message-input"
              className="textarea jt-copilot-input"
              rows={2}
              maxLength={MAX_MESSAGE_CHARS}
              placeholder="Ask about your applications, interview prep, resume alignment, or use Voice Input..."
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (validationError) setValidationError('');
              }}
              onKeyDown={handleKeyDown}
              disabled={sending}
            />

            {validationError ? (
              <span className="form-error" role="alert">
                {validationError}
              </span>
            ) : null}

            <div className="jt-copilot-composer-footer">
              <div className="jt-copilot-composer-meta">
                <span className="text-xs text-muted mono">
                  {input.length} / {MAX_MESSAGE_CHARS} · Enter to send · History capped at{' '}
                  {MAX_HISTORY_TURNS} turns
                </span>
              </div>
              <div className="jt-copilot-composer-controls">
                <label htmlFor="copilot-voice-language" className="sr-only">
                  Voice transcription language
                </label>
                <select
                  id="copilot-voice-language"
                  className="select jt-voice-lang-select"
                  value={voiceLanguage}
                  onChange={(e) => setVoiceLanguage(e.target.value)}
                  disabled={sending || voiceStatus !== 'idle'}
                  aria-label="Voice transcription language"
                >
                  {VOICE_LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={`btn btn-secondary jt-voice-mic-btn ${
                    voiceStatus === 'recording' ? 'is-recording' : ''
                  }`}
                  onClick={voiceStatus === 'recording' ? handleStopAndTranscribe : handleStartVoice}
                  disabled={sending || voiceStatus === 'transcribing'}
                  aria-label={
                    voiceStatus === 'recording'
                      ? 'Stop recording and transcribe'
                      : 'Record voice message'
                  }
                  aria-pressed={voiceStatus === 'recording'}
                >
                  <span className="jt-voice-mic-icon" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                      <line x1="12" x2="12" y1="19" y2="22" />
                    </svg>
                  </span>
                  <span>
                    {voiceStatus === 'transcribing'
                      ? 'Transcribing...'
                      : voiceStatus === 'recording'
                        ? 'Recording...'
                        : 'Voice Input'}
                  </span>
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={sending || voiceStatus !== 'idle'}
                >
                  {sending ? 'Thinking...' : 'Send'}
                </button>
              </div>
            </div>
          </form>
        </GlowCard>
      </div>
    </div>
  );
}
