import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { extractFieldErrors } from '../api/client.js';
import { GlowCard } from '../components/common/GlowCard.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export function LoginPage() {
  const { isAuthenticated, loading, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!loading && isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address';
    }
    if (!password) {
      errors.password = 'Password is required';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    setFormError('');
    setFieldErrors({});

    try {
      await login({ email: trimmedEmail, password });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      if (err.code === 'EMAIL_NOT_VERIFIED') {
        const meta = err.details?.[0] || {};
        toast.info('Email verification required', 'Verify your email address to access your workspace.');
        navigate('/verify-email', {
          replace: true,
          state: {
            email: meta.email || trimmedEmail.toLowerCase(),
            source: 'login',
            emailSent: Boolean(meta.verificationSent),
            cooldownActive: Boolean(meta.cooldownActive),
            retryAfterSeconds: meta.retryAfterSeconds,
            resendCooldownSeconds: meta.resendCooldownSeconds,
            expiresInMinutes: meta.expiresInMinutes,
            deliveryError: meta.deliveryError || '',
            deliveryErrorCode: meta.deliveryErrorCode || '',
            from: location.state?.from,
          },
        });
        return;
      }
      const mapped = extractFieldErrors(err);
      if (Object.keys(mapped).length > 0) {
        setFieldErrors(mapped);
      }
      setFormError(err.message || 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-shell">
      <GlowCard as="div" tilt={false} className="auth-card">
        <div className="auth-header">
          <div className="auth-logo" aria-hidden="true">
            JT
          </div>
          <h1 className="auth-title">Sign in to Job Track Pro</h1>
          <p className="auth-subtitle">Track your applications, interviews, and search progress.</p>
        </div>

        <form className="form-stack" onSubmit={handleSubmit} noValidate>
          {formError ? (
            <div className="alert alert-error" role="alert">
              {formError}
            </div>
          ) : null}

          <div className="form-group">
            <label htmlFor="login-email" className="label">
              Email Address
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@example.com"
              required
            />
            {fieldErrors.email ? <span className="form-error">{fieldErrors.email}</span> : null}
          </div>

          <div className="form-group">
            <label htmlFor="login-password" className="label">
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              required
            />
            {fieldErrors.password ? (
              <span className="form-error">{fieldErrors.password}</span>
            ) : null}
          </div>

          <button type="submit" className="btn btn-primary btn-lg w-full" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="auth-footer">
          Don&apos;t have an account? <Link to="/register">Create one</Link>
        </div>
      </GlowCard>
    </div>
  );
}
