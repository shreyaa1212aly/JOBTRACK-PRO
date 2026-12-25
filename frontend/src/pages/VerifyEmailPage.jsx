import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { extractFieldErrors } from '../api/client.js';
import { GlowCard } from '../components/common/GlowCard.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export function VerifyEmailPage() {
  const { isAuthenticated, loading, verifyEmail, resendVerification } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const routeState = location.state || {};
  const initialEmail = String(routeState.email || searchParams.get('email') || '').trim();
  const redirectTo = routeState.from?.pathname || '/dashboard';

  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(routeState.deliveryError || '');
  const [infoMessage, setInfoMessage] = useState(() => {
    if (routeState.deliveryError) {
      return '';
    }
    if (routeState.emailSent && initialEmail) {
      const exp = routeState.expiresInMinutes || 10;
      return `We sent a 6-digit verification code to ${initialEmail}. It expires in ${exp} minutes.`;
    }
    if (routeState.cooldownActive && initialEmail) {
      return `A verification code was recently sent to ${initialEmail}. Enter it below or wait for the resend timer.`;
    }
    if (routeState.source === 'login' && initialEmail) {
      return `Your account (${initialEmail}) requires email verification before accessing Job Track Pro.`;
    }
    return '';
  });
  const [isExpiredError, setIsExpiredError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(() => {
    if (Number.isFinite(routeState.retryAfterSeconds) && routeState.retryAfterSeconds > 0) {
      return Math.ceil(routeState.retryAfterSeconds);
    }
    if (routeState.emailSent && Number.isFinite(routeState.resendCooldownSeconds)) {
      return routeState.resendCooldownSeconds;
    }
    return 0;
  });

  useEffect(() => {
    if (cooldownSeconds <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  if (!loading && isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleCodeChange = (e) => {
    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 6);
    setCode(digitsOnly);
    if (fieldErrors.code) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next.code;
        return next;
      });
    }
    if (isExpiredError) {
      setIsExpiredError(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    const trimmedCode = code.trim();
    const errors = {};

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address';
    }
    if (!/^\d{6}$/.test(trimmedCode)) {
      errors.code = 'Enter the 6-digit verification code sent to your email';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    setFormError('');
    setFieldErrors({});
    setIsExpiredError(false);

    try {
      await verifyEmail({ email: trimmedEmail, code: trimmedCode });
      toast.success('Email verified', 'Welcome to Job Track Pro.');
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const mapped = extractFieldErrors(err);
      if (Object.keys(mapped).length > 0) {
        setFieldErrors(mapped);
      }
      if (err.code === 'VERIFICATION_CODE_EXPIRED' || err.status === 410) {
        setIsExpiredError(true);
      }
      setFormError(err.message || 'Unable to verify your email code');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFieldErrors((prev) => ({
        ...prev,
        email: 'Please enter a valid email address to resend the code',
      }));
      return;
    }

    setResending(true);
    setFormError('');
    setIsExpiredError(false);

    try {
      const res = await resendVerification({ email: trimmedEmail });
      const nextCooldown = res?.resendCooldownSeconds || 60;
      const exp = res?.expiresInMinutes || 10;
      setCooldownSeconds(nextCooldown);
      setInfoMessage(
        res?.message || `A new verification code has been sent to ${trimmedEmail} (expires in ${exp} minutes).`
      );
      toast.success('Verification code sent', `Check ${trimmedEmail} for your new 6-digit code.`);
    } catch (err) {
      const retryAfter = err?.details?.[0]?.retryAfterSeconds;
      if (err.status === 429 && Number.isFinite(retryAfter) && retryAfter > 0) {
        setCooldownSeconds(Math.ceil(retryAfter));
      }
      setFormError(err.message || 'Unable to resend verification code');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="auth-shell">
      <GlowCard as="div" tilt={false} className="auth-card jt-verify-card">
        <div className="auth-header">
          <div className="auth-logo" aria-hidden="true">
            JT
          </div>
          <h1 className="auth-title">Verify your email</h1>
          <p className="auth-subtitle">
            Confirm mailbox ownership before accessing your Job Track Pro workspace.
          </p>
        </div>

        <form className="form-stack" onSubmit={handleSubmit} noValidate>
          {infoMessage ? (
            <div className="alert alert-info" role="status">
              {infoMessage}
            </div>
          ) : null}

          {formError ? (
            <div className="alert alert-error" role="alert">
              <div className="jt-verify-error-body">
                <span>{formError}</span>
                {isExpiredError ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm mt-2"
                    onClick={handleResend}
                    disabled={resending || cooldownSeconds > 0}
                  >
                    {resending
                      ? 'Sending...'
                      : cooldownSeconds > 0
                        ? `Resend in ${cooldownSeconds}s`
                        : 'Send New Code'}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="form-group">
            <label htmlFor="verify-email" className="label">
              Email Address
            </label>
            <input
              id="verify-email"
              name="email"
              type="email"
              autoComplete="email"
              className="input"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) {
                  setFieldErrors((prev) => {
                    const next = { ...prev };
                    delete next.email;
                    return next;
                  });
                }
              }}
              placeholder="alex@example.com"
              required
            />
            {fieldErrors.email ? <span className="form-error">{fieldErrors.email}</span> : null}
          </div>

          <div className="form-group">
            <label htmlFor="verify-code" className="label">
              6-Digit Verification Code
            </label>
            <input
              id="verify-code"
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              className="input jt-otp-input"
              value={code}
              onChange={handleCodeChange}
              placeholder="000000"
              maxLength={6}
              required
            />
            {fieldErrors.code ? <span className="form-error">{fieldErrors.code}</span> : null}
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-lg w-full"
            disabled={submitting || resending}
          >
            {submitting ? 'Verifying code...' : 'Verify Email & Continue'}
          </button>

          <div className="jt-verify-actions">
            <span className="text-xs text-muted">Didn&apos;t receive the email?</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleResend}
              disabled={resending || submitting || cooldownSeconds > 0}
            >
              {resending
                ? 'Sending...'
                : cooldownSeconds > 0
                  ? `Resend code (${cooldownSeconds}s)`
                  : 'Resend Verification Code'}
            </button>
          </div>
        </form>

        <div className="auth-footer">
          Need a different account? <Link to="/login">Back to Sign In</Link>
        </div>
      </GlowCard>
    </div>
  );
}
