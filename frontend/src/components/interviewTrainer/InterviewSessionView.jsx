import { useCallback, useEffect, useRef, useState } from 'react';
import { interviewTrainerApi } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import {
  checkMicrophonePermission,
  createVoiceRecorder,
  formatRecordingTime,
  isVoiceRecordingSupported,
  MAX_VOICE_SECONDS,
} from '../../utils/audioRecorder.js';
import { GlowCard } from '../common/GlowCard.jsx';
import { Modal } from '../common/Modal.jsx';
import { InterviewerStage } from './InterviewerStage.jsx';

const MAX_ANSWER_CHARS = 5000;

const VOICE_LANGUAGES = [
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

export function InterviewSessionView({
  session,
  turns = [],
  currentTurn,
  voiceStatus = null,
  submitting = false,
  finishing = false,
  error = '',
  onSubmitAnswer,
  onFinishEarly,
}) {
  const toast = useToast();

  const [mode, setMode] = useState(() =>
    session?.preferred_mode === 'voice' ? 'voice' : 'text'
  );
  const [answer, setAnswer] = useState('');
  const [answerSource, setAnswerSource] = useState('text');
  const [hasTranscript, setHasTranscript] = useState(false);
  const [validationError, setValidationError] = useState('');

  const [voiceState, setVoiceState] = useState('idle'); // 'idle' | 'recording' | 'paused' | 'processing'
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceLanguage, setVoiceLanguage] = useState('en-IN');
  const [voiceError, setVoiceError] = useState('');
  const [micPermission, setMicPermission] = useState(() =>
    isVoiceRecordingSupported() ? 'prompt' : 'unsupported'
  );
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);

  const recorderRef = useRef(null);
  const audioElRef = useRef(null);
  const audioUrlRef = useRef(null);
  const mountedRef = useRef(true);
  const lastSpokenTurnIdRef = useRef(null);

  const answeredTurns = turns.filter((t) => t.user_answer !== null && t.user_answer !== '');
  const totalQuestions = session?.question_count || Math.max(turns.length, 1);
  const activeStep = currentTurn ? currentTurn.turn_index : answeredTurns.length;
  const progressPct = Math.min(100, Math.round((answeredTurns.length / totalQuestions) * 100));

  const stopPlayback = useCallback(() => {
    if (audioElRef.current) {
      try {
        audioElRef.current.pause();
        audioElRef.current.src = '';
      } catch {
        // Ignore media element cleanup errors
      }
      audioElRef.current = null;
    }
    if (audioUrlRef.current && typeof URL?.revokeObjectURL === 'function') {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && typeof window.speechSynthesis?.cancel === 'function') {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors
      }
    }
    if (mountedRef.current) {
      setIsSpeaking(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    checkMicrophonePermission().then((perm) => {
      if (mountedRef.current) {
        setMicPermission(perm);
      }
    });
    return () => {
      mountedRef.current = false;
      recorderRef.current?.cancel?.();
      recorderRef.current = null;
      stopPlayback();
    };
  }, [stopPlayback]);

  const playQuestionAudio = useCallback(
    async ({ allowBrowserFallback = true } = {}) => {
      if (!currentTurn?.question_text) return;
      stopPlayback();
      setVoiceError('');

      if (voiceStatus?.ttsConfigured) {
        setIsSpeaking(true);
        try {
          const ttsLang = voiceLanguage === 'indic-auto' ? 'en-IN' : voiceLanguage;
          const audioBlob = await interviewTrainerApi.speakQuestion({
            text: currentTurn.question_text,
            sessionId: session.id,
            languageCode: ttsLang,
          });
          if (!mountedRef.current) return;

          if (typeof URL?.createObjectURL === 'function' && typeof Audio === 'function') {
            const url = URL.createObjectURL(audioBlob);
            audioUrlRef.current = url;
            const audio = new Audio(url);
            audioElRef.current = audio;
            audio.onended = () => {
              stopPlayback();
            };
            audio.onerror = () => {
              stopPlayback();
              if (mountedRef.current) {
                setVoiceError('Unable to play synthesized question audio in this browser.');
              }
            };
            await audio.play().catch(() => {
              stopPlayback();
            });
          } else {
            setIsSpeaking(false);
          }
          return;
        } catch (err) {
          if (!mountedRef.current) return;
          setIsSpeaking(false);
          const msg = err?.message || 'Gnani voice playback is unavailable right now.';
          setVoiceError(msg);
          if (!allowBrowserFallback) return;
        }
      }

      if (
        allowBrowserFallback &&
        typeof window !== 'undefined' &&
        typeof window.speechSynthesis?.speak === 'function' &&
        typeof window.SpeechSynthesisUtterance === 'function'
      ) {
        try {
          const utterance = new window.SpeechSynthesisUtterance(currentTurn.question_text);
          utterance.lang = voiceLanguage === 'indic-auto' ? 'en-IN' : voiceLanguage;
          utterance.onstart = () => {
            if (mountedRef.current) setIsSpeaking(true);
          };
          utterance.onend = () => {
            if (mountedRef.current) setIsSpeaking(false);
          };
          utterance.onerror = () => {
            if (mountedRef.current) setIsSpeaking(false);
          };
          setIsSpeaking(true);
          window.speechSynthesis.speak(utterance);
        } catch {
          setIsSpeaking(false);
        }
      } else if (!voiceStatus?.ttsConfigured) {
        setVoiceError(
          voiceStatus?.reason ||
            'Gnani voice synthesis is not configured on the server. Read the question above or switch to Text Mode.'
        );
      }
    },
    [currentTurn?.question_text, session?.id, stopPlayback, voiceLanguage, voiceStatus]
  );

  useEffect(() => {
    if (
      mode === 'voice' &&
      currentTurn?.id &&
      lastSpokenTurnIdRef.current !== currentTurn.id &&
      voiceStatus?.ttsConfigured
    ) {
      lastSpokenTurnIdRef.current = currentTurn.id;
      playQuestionAudio({ allowBrowserFallback: false });
    }
  }, [currentTurn?.id, mode, playQuestionAudio, voiceStatus?.ttsConfigured]);

  const transcribeRecordingResult = useCallback(
    async (recordingResult) => {
      if (!recordingResult || !recordingResult.blob || recordingResult.blob.size === 0) {
        if (mountedRef.current) {
          setVoiceState('idle');
          setRecordingSeconds(0);
          setVoiceError('No audio was captured. Please try speaking again or type your answer.');
        }
        return;
      }

      setVoiceState('processing');
      setVoiceError('');

      try {
        const res = await interviewTrainerApi.transcribeVoice({
          sessionId: session.id,
          audioBlob: recordingResult.blob,
          filename: recordingResult.filename || 'voice-answer.wav',
          languageCode: voiceLanguage,
          durationSeconds: recordingResult.durationSeconds,
        });
        const transcriptText = String(res?.transcript || '').trim();
        if (!mountedRef.current) return;

        if (!transcriptText) {
          setVoiceError('No speech was detected. Please retry recording or type your answer.');
          return;
        }

        setAnswer((prev) => {
          const existing = String(prev || '');
          const separator = existing.length > 0 && !/\s$/.test(existing) ? ' ' : '';
          return `${existing}${separator}${transcriptText}`.slice(0, MAX_ANSWER_CHARS);
        });
        setAnswerSource('voice');
        setHasTranscript(true);
        setValidationError('');
        toast.success('Answer transcribed', 'Review or edit your answer before submitting.');
      } catch (err) {
        if (!mountedRef.current) return;
        const msg = err?.message || 'Unable to transcribe audio right now. You can type your answer instead.';
        setVoiceError(msg);
        toast.error('Voice transcription error', msg);
      } finally {
        if (mountedRef.current) {
          setVoiceState('idle');
          setRecordingSeconds(0);
        }
      }
    },
    [session?.id, toast, voiceLanguage]
  );

  const handleStartRecording = async () => {
    if (submitting || finishing || voiceState !== 'idle') return;
    stopPlayback();
    setVoiceError('');
    setValidationError('');

    if (!isVoiceRecordingSupported()) {
      const msg =
        'Voice recording is not supported in this browser. Switch to Text Mode to continue.';
      setMicPermission('unsupported');
      setVoiceError(msg);
      toast.error('Microphone unavailable', msg);
      return;
    }

    const recorder = createVoiceRecorder({
      maxDurationSeconds: MAX_VOICE_SECONDS,
      onTick: (secs) => {
        if (mountedRef.current) setRecordingSeconds(secs);
      },
      onStateChange: (next) => {
        if (!mountedRef.current) return;
        if (next === 'recording' || next === 'paused' || next === 'processing') {
          setVoiceState(next);
        }
      },
      onMaxDuration: (result) => {
        recorderRef.current = null;
        if (mountedRef.current) {
          toast.info('30-second clip limit reached', 'Transcribing your spoken answer...');
          transcribeRecordingResult(result);
        }
      },
    });

    recorderRef.current = recorder;

    try {
      await recorder.start();
      if (!mountedRef.current) {
        recorder.cancel();
        return;
      }
      setMicPermission('granted');
      setRecordingSeconds(0);
      setVoiceState('recording');
    } catch (err) {
      recorderRef.current = null;
      const msg = err?.message || 'Microphone access failed.';
      if (/denied/i.test(msg)) {
        setMicPermission('denied');
      }
      if (mountedRef.current) {
        setVoiceState('idle');
        setRecordingSeconds(0);
        setVoiceError(msg);
        toast.error('Microphone error', msg);
      }
    }
  };

  const handlePauseRecording = async () => {
    if (voiceState !== 'recording' || !recorderRef.current) return;
    await recorderRef.current.pause?.();
  };

  const handleResumeRecording = async () => {
    if (voiceState !== 'paused' || !recorderRef.current) return;
    await recorderRef.current.resume?.();
  };

  const handleStopAndTranscribe = async () => {
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (!recorder || (voiceState !== 'recording' && voiceState !== 'paused')) return;
    const result = recorder.stop();
    await transcribeRecordingResult(result);
  };

  const handleCancelRecording = () => {
    const recorder = recorderRef.current;
    recorderRef.current = null;
    recorder?.cancel?.();
    setVoiceState('idle');
    setRecordingSeconds(0);
    setVoiceError('');
    toast.info('Recording cancelled');
  };

  const handleRetryVoiceAnswer = async () => {
    setAnswer('');
    setAnswerSource('text');
    setHasTranscript(false);
    setVoiceError('');
    await handleStartRecording();
  };

  const handleToggleMode = () => {
    if (voiceState === 'recording' || voiceState === 'paused') {
      handleCancelRecording();
    }
    stopPlayback();
    const next = mode === 'voice' ? 'text' : 'voice';
    setMode(next);
    toast.info(next === 'voice' ? 'Switched to Voice Mode' : 'Switched to Text Mode');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || finishing || voiceState !== 'idle') return;
    const trimmed = answer.trim();
    if (!trimmed) {
      setValidationError('Please enter or record your answer before submitting.');
      return;
    }
    if (trimmed.length > MAX_ANSWER_CHARS) {
      setValidationError(`Answer must be ${MAX_ANSWER_CHARS} characters or fewer.`);
      return;
    }

    stopPlayback();
    setValidationError('');
    const ok = await onSubmitAnswer(trimmed, {
      answer_source: answerSource,
      turn_id: currentTurn?.id,
    });
    if (ok) {
      setAnswer('');
      setAnswerSource('text');
      setHasTranscript(false);
    }
  };

  const stageState =
    submitting || finishing || voiceState === 'processing'
      ? 'processing'
      : voiceState === 'recording'
        ? 'listening'
        : voiceState === 'paused'
          ? 'paused'
          : isSpeaking
            ? 'speaking'
            : 'idle';

  return (
    <div className="jt-trainer-session-stack">
      <GlowCard as="section" tilt={false} className="card">
        <div className="jt-trainer-session-header">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="card-title">{session.target_role}</h2>
              <span className="jt-trainer-tag">{session.interview_type}</span>
              <span className="jt-trainer-tag">{session.difficulty}</span>
              <span className="jt-trainer-tag">{session.experience_level}</span>
            </div>
            <p className="card-subtitle mt-1">
              Question {activeStep} of {totalQuestions} · {answeredTurns.length} answered
            </p>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setConfirmEndOpen(true)}
            disabled={submitting || finishing || answeredTurns.length === 0}
            title={
              answeredTurns.length === 0
                ? 'Submit at least one answer before finishing'
                : 'Finish interview now and generate full report'
            }
          >
            {finishing ? 'Generating report...' : 'Finish & Score Interview'}
          </button>
        </div>

        <div
          className="jt-trainer-progress-track mt-3"
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Interview session progress"
        >
          <div className="jt-trainer-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </GlowCard>

      <InterviewerStage
        stageState={stageState}
        mode={mode}
        micPermission={micPermission}
        voiceConfigured={Boolean(voiceStatus?.configured)}
        isSpeaking={isSpeaking}
        onPlayQuestion={() => playQuestionAudio({ allowBrowserFallback: true })}
        onStopSpeaking={stopPlayback}
        onToggleMode={handleToggleMode}
        disabled={submitting || finishing || voiceState === 'processing'}
      />

      {error ? (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      ) : null}

      {voiceError ? (
        <div className="alert alert-warning justify-between items-center" role="alert">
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

      {currentTurn ? (
        <GlowCard as="section" tilt={false} delayIndex={1} className="card jt-trainer-question-card">
          <div className="flex items-center gap-2 flex-wrap mb-3">
            <span className="jt-trainer-q-badge">Question {currentTurn.turn_index}</span>
            {currentTurn.question_topic ? (
              <span className="jt-trainer-tag">{currentTurn.question_topic}</span>
            ) : null}
            {currentTurn.is_follow_up ? (
              <span className="jt-trainer-followup-badge">Follow-Up Question</span>
            ) : null}
          </div>

          <p className="jt-trainer-question-text">{currentTurn.question_text}</p>

          {mode === 'voice' ? (
            <div className="jt-trainer-voice-controls mt-4" role="region" aria-label="Voice answer controls">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <label htmlFor="trainer-voice-language" className="sr-only">
                    Voice language
                  </label>
                  <select
                    id="trainer-voice-language"
                    className="select jt-voice-lang-select"
                    value={voiceLanguage}
                    onChange={(e) => setVoiceLanguage(e.target.value)}
                    disabled={voiceState !== 'idle' || submitting}
                  >
                    {VOICE_LANGUAGES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  {voiceState === 'idle' ? (
                    <button
                      type="button"
                      className="btn btn-primary jt-voice-mic-glow"
                      onClick={handleStartRecording}
                      disabled={submitting || finishing}
                    >
                      {hasTranscript ? 'Append Voice Clip' : 'Record Answer'}
                    </button>
                  ) : null}

                  {voiceState === 'recording' ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={handlePauseRecording}
                      >
                        Pause
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={handleStopAndTranscribe}
                      >
                        Stop &amp; Transcribe
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={handleCancelRecording}
                      >
                        Cancel
                      </button>
                    </>
                  ) : null}

                  {voiceState === 'paused' ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={handleResumeRecording}
                      >
                        Resume
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={handleStopAndTranscribe}
                      >
                        Stop &amp; Transcribe
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={handleCancelRecording}
                      >
                        Cancel
                      </button>
                    </>
                  ) : null}

                  {voiceState === 'processing' ? (
                    <span className="text-sm text-secondary">
                      Transcribing spoken answer with Gnani...
                    </span>
                  ) : null}
                </div>

                {voiceState === 'recording' || voiceState === 'paused' ? (
                  <span className="jt-voice-timer mono">
                    {formatRecordingTime(recordingSeconds)} / {formatRecordingTime(MAX_VOICE_SECONDS)}
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          <form className="form-stack mt-4" onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label htmlFor="trainer-answer-input" className="label" style={{ marginBottom: 0 }}>
                  {mode === 'voice'
                    ? 'Transcribed Answer (Review & Edit Before Submitting)'
                    : 'Your Answer (Text Mode)'}
                </label>
                {hasTranscript ? (
                  <div className="flex items-center gap-2">
                    <span className="jt-trainer-followup-badge">Voice Transcript</span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={handleRetryVoiceAnswer}
                      disabled={submitting || voiceState !== 'idle'}
                    >
                      Retry Recording
                    </button>
                  </div>
                ) : null}
              </div>

              <textarea
                id="trainer-answer-input"
                className="textarea jt-trainer-answer-box"
                rows={6}
                maxLength={MAX_ANSWER_CHARS}
                placeholder={
                  mode === 'voice'
                    ? 'Click "Record Answer" above to transcribe your speech, or type directly here...'
                    : 'Structure your answer clearly (e.g. context, actions, trade-offs, and concrete results)...'
                }
                value={answer}
                onChange={(e) => {
                  setAnswer(e.target.value);
                  if (validationError) setValidationError('');
                }}
                disabled={submitting || finishing || voiceState === 'processing'}
              />
              <div className="flex items-center justify-between gap-2">
                {validationError ? (
                  <span className="form-error" role="alert">
                    {validationError}
                  </span>
                ) : (
                  <span className="form-hint">
                    Each answer is evaluated immediately before moving to the next question.
                  </span>
                )}
                <span className="form-hint mono">
                  {answer.length} / {MAX_ANSWER_CHARS}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting || finishing || voiceState !== 'idle'}
              >
                {submitting
                  ? 'Evaluating answer...'
                  : currentTurn.turn_index >= totalQuestions
                    ? 'Submit Final Answer'
                    : 'Submit & Next Question'}
              </button>
            </div>
          </form>
        </GlowCard>
      ) : null}

      {answeredTurns.length > 0 ? (
        <section className="jt-trainer-feedback-history" aria-label="Session turn feedback">
          <h3 className="card-title mb-3">Evaluated Answers ({answeredTurns.length})</h3>
          <div className="jt-trainer-turn-list">
            {[...answeredTurns].reverse().map((turn) => (
              <GlowCard key={turn.id} as="article" tilt={false} className="card jt-trainer-turn-card">
                <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="jt-trainer-q-badge">Q{turn.turn_index}</span>
                    {turn.question_topic ? (
                      <span className="text-xs text-muted">{turn.question_topic}</span>
                    ) : null}
                    <span className="jt-trainer-tag">
                      {turn.answer_source === 'voice' ? 'Voice Answer' : 'Text Answer'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="jt-trainer-score-pill">Overall {turn.overall_score}/100</span>
                    <span className="jt-trainer-tag">Comm {turn.communication_score}</span>
                    {turn.technical_accuracy_score !== null ? (
                      <span className="jt-trainer-tag">Tech {turn.technical_accuracy_score}</span>
                    ) : null}
                    <span className="jt-trainer-tag">Rel {turn.relevance_score}</span>
                  </div>
                </div>

                <p className="text-sm font-semibold mb-2">{turn.question_text}</p>
                <p className="text-xs text-secondary mb-3">
                  <strong>Your answer:</strong> {turn.user_answer}
                </p>

                {turn.evaluation ? (
                  <div className="jt-trainer-turn-feedback">
                    <p className="text-sm mb-2">
                      <strong>Feedback:</strong> {turn.evaluation.feedback}
                    </p>
                    {turn.evaluation.suggested_answer ? (
                      <div className="jt-trainer-suggested-box">
                        <strong className="text-xs uppercase">Suggested Improved Answer</strong>
                        <p className="text-xs text-secondary mt-1">
                          {turn.evaluation.suggested_answer}
                        </p>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </GlowCard>
            ))}
          </div>
        </section>
      ) : null}

      <Modal
        isOpen={confirmEndOpen}
        onClose={() => setConfirmEndOpen(false)}
        title="Finish Mock Interview?"
      >
        <p className="text-sm text-secondary mb-4">
          You have answered {answeredTurns.length} of {totalQuestions} questions. Ending now will
          generate your overall score and performance report based on your submitted answers.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setConfirmEndOpen(false)}
            disabled={finishing}
          >
            Continue Interview
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={finishing}
            onClick={async () => {
              setConfirmEndOpen(false);
              await onFinishEarly();
            }}
          >
            {finishing ? 'Generating report...' : 'Confirm & Generate Report'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
