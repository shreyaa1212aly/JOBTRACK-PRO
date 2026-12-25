import { useState } from 'react';
import { GlowCard } from '../common/GlowCard.jsx';

export const TRAINER_INTERVIEW_TYPES = [
  'HR',
  'Technical',
  'Behavioral',
  'Software Development',
  'DSA',
  'AI/ML',
  'System Design',
];

export const EXPERIENCE_LEVEL_OPTIONS = [
  { value: 'entry', label: 'Entry / Fresher (0–1 yrs)' },
  { value: 'mid', label: 'Mid-Level (2–4 yrs)' },
  { value: 'senior', label: 'Senior (5–8 yrs)' },
  { value: 'lead', label: 'Staff / Lead (8+ yrs)' },
];

export const DIFFICULTY_OPTIONS = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
];

export const INTERVIEW_MODE_OPTIONS = [
  {
    value: 'text',
    label: 'Text Mode',
    hint: 'Read questions and type structured responses',
  },
  {
    value: 'voice',
    label: 'Voice Mode',
    hint: 'AI speaks questions aloud and transcribes your spoken answers',
  },
];

export function InterviewSetupCard({
  defaultRole = '',
  prefill = null,
  applications = [],
  documents = [],
  providerStatus = null,
  starting = false,
  error = '',
  onStart,
}) {
  const [targetRole, setTargetRole] = useState(prefill?.target_role || defaultRole);
  const [experienceLevel, setExperienceLevel] = useState('mid');
  const [interviewType, setInterviewType] = useState(
    TRAINER_INTERVIEW_TYPES.includes(prefill?.interview_type)
      ? prefill.interview_type
      : 'Technical'
  );
  const [difficulty, setDifficulty] = useState(
    DIFFICULTY_OPTIONS.some((d) => d.value === prefill?.difficulty)
      ? prefill.difficulty
      : 'medium'
  );
  const [questionCount, setQuestionCount] = useState(5);
  const [preferredMode, setPreferredMode] = useState('text');
  const [applicationId, setApplicationId] = useState(
    prefill?.application_id ? String(prefill.application_id) : ''
  );
  const [documentId, setDocumentId] = useState(
    prefill?.document_id ? String(prefill.document_id) : ''
  );
  const [jobDescription, setJobDescription] = useState(prefill?.job_description || '');
  const [validationError, setValidationError] = useState('');

  const voiceStatus = providerStatus?.voice || null;

  const handleApplicationChange = (e) => {
    const nextId = e.target.value;
    setApplicationId(nextId);
    if (nextId) {
      const app = applications.find((a) => String(a.id) === nextId);
      if (app && !targetRole.trim()) {
        setTargetRole(app.role_title || '');
      }
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmedRole = targetRole.trim();
    if (trimmedRole.length < 2 || trimmedRole.length > 120) {
      setValidationError('Please enter a target job role (2–120 characters).');
      return;
    }
    if (jobDescription.trim().length > 6000) {
      setValidationError('Job description must be 6000 characters or fewer.');
      return;
    }

    setValidationError('');
    const payload = {
      target_role: trimmedRole,
      experience_level: experienceLevel,
      interview_type: interviewType,
      difficulty,
      question_count: Number(questionCount),
      preferred_mode: preferredMode,
    };
    if (applicationId) payload.application_id = Number(applicationId);
    if (documentId) payload.document_id = Number(documentId);
    if (jobDescription.trim()) payload.job_description = jobDescription.trim();
    onStart(payload);
  };

  return (
    <GlowCard as="section" tilt={false} className="card jt-trainer-setup-card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Configure Mock Interview</h2>
          <p className="card-subtitle">
            Tailor your AI interviewer to a target role, round type, and optional resume or job description.
          </p>
        </div>
        {providerStatus ? (
          <span
            className={`jt-copilot-badge ${providerStatus.configured ? '' : 'jt-trainer-badge--warn'}`}
          >
            <span className="jt-copilot-badge-dot" aria-hidden="true" />
            {providerStatus.configured
              ? `Ready · ${providerStatus.model}`
              : 'AI Provider Unconfigured'}
          </span>
        ) : null}
      </div>

      {providerStatus && !providerStatus.configured ? (
        <div className="alert alert-error mb-4" role="alert">
          {providerStatus.reason || 'AI Interview Trainer requires GEMINI_API_KEY to be configured on the server.'}
        </div>
      ) : null}

      {prefill?.sourceLabel ? (
        <div className="alert alert-info mb-4" role="status">
          {prefill.sourceLabel}
        </div>
      ) : null}

      {error ? (
        <div className="alert alert-error mb-4" role="alert">
          {error}
        </div>
      ) : null}

      {validationError ? (
        <div className="alert alert-error mb-4" role="alert">
          {validationError}
        </div>
      ) : null}

      <form className="form-stack" onSubmit={handleSubmit} noValidate>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="trainer-target-role" className="label">
              Target Job Role *
            </label>
            <input
              id="trainer-target-role"
              type="text"
              className="input"
              maxLength={120}
              placeholder="e.g. Full-Stack Software Engineer"
              value={targetRole}
              onChange={(e) => {
                setTargetRole(e.target.value);
                if (validationError) setValidationError('');
              }}
              disabled={starting}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="trainer-experience-level" className="label">
              Experience Level
            </label>
            <select
              id="trainer-experience-level"
              className="select"
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value)}
              disabled={starting}
            >
              {EXPERIENCE_LEVEL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-group">
          <span className="label">Interview Type *</span>
          <div className="jt-trainer-pill-grid" role="radiogroup" aria-label="Interview type">
            {TRAINER_INTERVIEW_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={interviewType === type}
                className={`jt-trainer-pill ${interviewType === type ? 'is-active' : ''}`}
                onClick={() => setInterviewType(type)}
                disabled={starting}
              >
                {type}
              </button>
            ))}
          </div>
        </div>

        <div className="form-group">
          <span className="label">Interview Mode</span>
          <div className="jt-trainer-mode-grid" role="radiogroup" aria-label="Interview mode">
            {INTERVIEW_MODE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={preferredMode === opt.value}
                className={`jt-trainer-mode-card ${preferredMode === opt.value ? 'is-active' : ''}`}
                onClick={() => setPreferredMode(opt.value)}
                disabled={starting}
              >
                <span className="font-semibold text-sm">{opt.label}</span>
                <span className="text-xs text-muted">{opt.hint}</span>
              </button>
            ))}
          </div>
          {preferredMode === 'voice' && voiceStatus ? (
            <div
              className={`alert mt-2 ${voiceStatus.configured ? 'alert-info' : 'alert-warning'}`}
              role="status"
            >
              {voiceStatus.configured
                ? `Gnani Voice ready (${voiceStatus.sttModel} STT · ${voiceStatus.ttsModel} TTS). You can switch to Text Mode anytime during the interview.`
                : `${voiceStatus.reason} Spoken transcription and Gnani voice playback require GNANI_API_KEY on the server; you can still start and switch to Text Mode anytime.`}
            </div>
          ) : null}
        </div>

        <div className="form-row">
          <div className="form-group">
            <span className="label">Difficulty</span>
            <div className="jt-trainer-pill-grid" role="radiogroup" aria-label="Difficulty">
              {DIFFICULTY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={difficulty === opt.value}
                  className={`jt-trainer-pill ${difficulty === opt.value ? 'is-active' : ''}`}
                  onClick={() => setDifficulty(opt.value)}
                  disabled={starting}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="trainer-question-count" className="label">
              Session Length
            </label>
            <select
              id="trainer-question-count"
              className="select"
              value={questionCount}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
              disabled={starting}
            >
              <option value={3}>3 Questions (Quick Sprint)</option>
              <option value={5}>5 Questions (Standard Round)</option>
              <option value={7}>7 Questions (Deep Dive)</option>
            </select>
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label htmlFor="trainer-application-select" className="label">
              Linked Job Application (Optional)
            </label>
            <select
              id="trainer-application-select"
              className="select"
              value={applicationId}
              onChange={handleApplicationChange}
              disabled={starting}
            >
              <option value="">None (General mock interview)</option>
              {applications.map((app) => (
                <option key={app.id} value={String(app.id)}>
                  {app.role_title} — {app.company} ({app.status})
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="trainer-document-select" className="label">
              Uploaded Resume (Optional)
            </label>
            <select
              id="trainer-document-select"
              className="select"
              value={documentId}
              onChange={(e) => setDocumentId(e.target.value)}
              disabled={starting}
            >
              <option value="">None (Do not attach resume)</option>
              {documents.map((doc) => (
                <option key={doc.id} value={String(doc.id)}>
                  {doc.name} (v{doc.current_version})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="trainer-jd-input" className="label">
            Target Job Description (Optional)
          </label>
          <textarea
            id="trainer-jd-input"
            className="textarea"
            rows={4}
            maxLength={6000}
            placeholder="Paste job requirements or tech stack details to tailor interview questions..."
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            disabled={starting}
          />
          <span className="form-hint mono text-right">{jobDescription.length} / 6000</span>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="btn btn-primary btn-lg"
            disabled={starting || (providerStatus && !providerStatus.configured)}
          >
            {starting ? 'Generating first question...' : 'Start Mock Interview'}
          </button>
        </div>
      </form>
    </GlowCard>
  );
}
