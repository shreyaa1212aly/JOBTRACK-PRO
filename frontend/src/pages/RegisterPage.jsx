import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { extractFieldErrors } from '../api/client.js';
import { GlowCard } from '../components/common/GlowCard.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export function RegisterPage() {
  const { isAuthenticated, loading, register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [values, setValues] = useState({
    name: '',
    email: '',
    password: '',
    target_role: '',
    location: '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!loading && isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleChange = (e) => {
    const { name, value } = e.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errors = {};
    const name = values.name.trim();
    const email = values.email.trim();
    const targetRole = values.target_role.trim();
    const location = values.location.trim();

    if (name.length < 2 || name.length > 100) {
      errors.name = 'Full name must be between 2 and 100 characters';
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = 'Please enter a valid email address';
    }
    if (values.password.length < 8 || values.password.length > 128) {
      errors.password = 'Password must be between 8 and 128 characters';
    }
    if (targetRole.length > 120) {
      errors.target_role = 'Target role must be 120 characters or fewer';
    }
    if (location.length > 120) {
      errors.location = 'Location must be 120 characters or fewer';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    setFormError('');
    setFieldErrors({});

    try {
      const res = await register({
        name,
        email,
        password: values.password,
        target_role: targetRole,
        location,
      });
      toast.success(
        'Verification code sent',
        `Enter the 6-digit code sent to ${res?.user?.email || email}.`
      );
      navigate('/verify-email', {
        replace: true,
        state: {
          email: res?.user?.email || email.toLowerCase(),
          source: 'register',
          emailSent: Boolean(res?.emailSent),
          expiresInMinutes: res?.expiresInMinutes || 10,
          resendCooldownSeconds: res?.resendCooldownSeconds || 60,
        },
      });
    } catch (err) {
      const mapped = extractFieldErrors(err);
      if (Object.keys(mapped).length > 0) {
        setFieldErrors(mapped);
      }
      setFormError(err.message || 'Unable to create account');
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
          <h1 className="auth-title">Create your account</h1>
          <p className="auth-subtitle">Start organizing your job search in one place.</p>
        </div>

        <form className="form-stack" onSubmit={handleSubmit} noValidate>
          {formError ? (
            <div className="alert alert-error" role="alert">
              {formError}
            </div>
          ) : null}

          <div className="form-group">
            <label htmlFor="reg-name" className="label">
              Full Name *
            </label>
            <input
              id="reg-name"
              name="name"
              type="text"
              autoComplete="name"
              className="input"
              value={values.name}
              onChange={handleChange}
              placeholder="Alex Rivera"
              required
            />
            {fieldErrors.name ? <span className="form-error">{fieldErrors.name}</span> : null}
          </div>

          <div className="form-group">
            <label htmlFor="reg-email" className="label">
              Email Address *
            </label>
            <input
              id="reg-email"
              name="email"
              type="email"
              autoComplete="email"
              className="input"
              value={values.email}
              onChange={handleChange}
              placeholder="alex@example.com"
              required
            />
            {fieldErrors.email ? <span className="form-error">{fieldErrors.email}</span> : null}
          </div>

          <div className="form-group">
            <label htmlFor="reg-password" className="label">
              Password *
            </label>
            <input
              id="reg-password"
              name="password"
              type="password"
              autoComplete="new-password"
              className="input"
              value={values.password}
              onChange={handleChange}
              placeholder="At least 8 characters"
              required
            />
            {fieldErrors.password ? (
              <span className="form-error">{fieldErrors.password}</span>
            ) : null}
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="reg-target-role" className="label">
                Target Role
              </label>
              <input
                id="reg-target-role"
                name="target_role"
                type="text"
                className="input"
                value={values.target_role}
                onChange={handleChange}
                placeholder="Full-Stack Engineer"
              />
              {fieldErrors.target_role ? (
                <span className="form-error">{fieldErrors.target_role}</span>
              ) : null}
            </div>

            <div className="form-group">
              <label htmlFor="reg-location" className="label">
                Location
              </label>
              <input
                id="reg-location"
                name="location"
                type="text"
                className="input"
                value={values.location}
                onChange={handleChange}
                placeholder="Seattle, WA"
              />
              {fieldErrors.location ? (
                <span className="form-error">{fieldErrors.location}</span>
              ) : null}
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-lg w-full" disabled={submitting}>
            {submitting ? 'Creating account...' : 'Create Account'}
          </button>
        </form>

        <div className="auth-footer">
          Already have an account? <Link to="/login">Sign in</Link>
        </div>
      </GlowCard>
    </div>
  );
}
