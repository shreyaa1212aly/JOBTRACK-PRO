import { GlowCard } from '../common/GlowCard.jsx';

const WAVEFORM_BARS = [0.42, 0.78, 0.56, 0.94, 0.64, 0.88, 0.5, 0.92, 0.68, 0.82, 0.48, 0.72];

const STATE_LABELS = {
  speaking: 'AI Interviewer Speaking',
  listening: 'Listening to Your Answer',
  paused: 'Recording Paused',
  processing: 'Processing Audio & Evaluating',
  idle: 'Ready for Your Response',
};

const MIC_BADGES = {
  granted: { label: 'Mic Ready', tone: 'ready' },
  prompt: { label: 'Mic Permission Prompt', tone: 'neutral' },
  denied: { label: 'Mic Access Denied', tone: 'warn' },
  unsupported: { label: 'Mic Unsupported', tone: 'warn' },
};

export function InterviewerStage({
  stageState = 'idle', // 'idle' | 'speaking' | 'listening' | 'paused' | 'processing'
  mode = 'text', // 'text' | 'voice'
  micPermission = 'prompt',
  voiceConfigured = false,
  isSpeaking = false,
  onPlayQuestion,
  onStopSpeaking,
  onToggleMode,
  disabled = false,
}) {
  const micMeta = MIC_BADGES[micPermission] || MIC_BADGES.prompt;
  const stateLabel = STATE_LABELS[stageState] || STATE_LABELS.idle;
  const isAnimated = stageState === 'speaking' || stageState === 'listening' || stageState === 'processing';

  return (
    <GlowCard as="section" tilt={false} className="card jt-interviewer-stage" aria-label="AI Interviewer status">
      <div className="jt-interviewer-stage-row">
        <div className="jt-interviewer-identity">
          <div className={`jt-interviewer-orb jt-interviewer-orb--${stageState}`} aria-hidden="true">
            <span className="jt-interviewer-orb-core" />
          </div>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-sm">AI Interviewer</span>
              <span className={`jt-interviewer-state-pill jt-interviewer-state-pill--${stageState}`}>
                {stateLabel}
              </span>
            </div>

            <div className="jt-waveform" data-animated={isAnimated ? 'true' : 'false'} aria-hidden="true">
              {WAVEFORM_BARS.map((height, idx) => (
                <span
                  key={idx}
                  className={`jt-waveform-bar jt-waveform-bar--${stageState}`}
                  style={{
                    '--jt-bar-scale': height,
                    '--jt-bar-delay': `${idx * 70}ms`,
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="jt-interviewer-controls">
          <span className={`jt-mic-status-pill jt-mic-status-pill--${micMeta.tone}`}>
            {micMeta.label}
          </span>

          <span className="jt-trainer-tag">
            {mode === 'voice'
              ? voiceConfigured
                ? 'Voice Mode · Gnani'
                : 'Voice Mode · Fallback'
              : 'Text Mode'}
          </span>

          {mode === 'voice' ? (
            isSpeaking ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onStopSpeaking}
              >
                Stop Audio
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onPlayQuestion}
                disabled={disabled}
              >
                Speak Question
              </button>
            )
          ) : null}

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onToggleMode}
            disabled={disabled}
          >
            {mode === 'voice' ? 'Switch to Text Mode' : 'Switch to Voice Mode'}
          </button>
        </div>
      </div>
    </GlowCard>
  );
}
