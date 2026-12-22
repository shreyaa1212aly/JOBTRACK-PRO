import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { documentsApi, extractFieldErrors } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

function isValidIanaTimeZone(tz) {
  if (typeof tz !== 'string' || !tz.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

export function ProfilePage() {
  const { user, updateProfile, changePassword } = useAuth();

  const [profileValues, setProfileValues] = useState({
    name: user?.name || '',
    target_role: user?.target_role || '',
    location: user?.location || '',
    timezone: user?.timezone || 'Asia/Kolkata',
  });
  const [useCustomTimezone, setUseCustomTimezone] = useState(() => {
    const tz = user?.timezone || 'Asia/Kolkata';
    return !COMMON_TIMEZONES.includes(tz);
  });
  const [profileErrors, setProfileErrors] = useState({});
  const [profileErrorMsg, setProfileErrorMsg] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [passwordValues, setPasswordValues] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordErrorMsg, setPasswordErrorMsg] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [defaultResume, setDefaultResume] = useState(null);
  const [resumeCount, setResumeCount] = useState(0);

  useEffect(() => {
    let active = true;
    documentsApi
      .list({ document_type: 'resume' })
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.documents) ? res.documents : [];
        setResumeCount(list.length);
        setDefaultResume(list.find((d) => d.is_default) || null);
      })
      .catch(() => {
        if (!active) return;
        setResumeCount(0);
        setDefaultResume(null);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user) {
      const tz = user.timezone || 'Asia/Kolkata';
      setProfileValues({
        name: user.name || '',
        target_role: user.target_role || '',
        location: user.location || '',
        timezone: tz,
      });
      setUseCustomTimezone(!COMMON_TIMEZONES.includes(tz));
    }
  }, [user]);

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    const errors = {};
    const name = profileValues.name.trim();
    const targetRole = profileValues.target_role.trim();
    const location = profileValues.location.trim();
    const timezone = profileValues.timezone.trim();

    if (name.length < 2 || name.length > 100) {
      errors.name = 'Name must be between 2 and 100 characters';
    }
    if (targetRole.length > 120) {
      errors.target_role = 'Target role must be 120 characters or fewer';
    }
    if (location.length > 120) {
      errors.location = 'Location must be 120 characters or fewer';
    }
    if (!isValidIanaTimeZone(timezone)) {
      errors.timezone = 'Please enter a valid IANA timezone (e.g. Asia/Kolkata)';
    }

    if (Object.keys(errors).length > 0) {
      setProfileErrors(errors);
      return;
    }

    setSavingProfile(true);
    setProfileErrors({});
    setProfileErrorMsg('');
    setProfileSuccess('');

    try {
      await updateProfile({
        name,
        target_role: targetRole,
        location,
        timezone,
      });
      setProfileSuccess('Profile updated successfully.');
    } catch (err) {
      const mapped = extractFieldErrors(err);
      if (Object.keys(mapped).length > 0) {
        setProfileErrors(mapped);
      }
      setProfileErrorMsg(err.message || 'Unable to update profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    const errors = {};

    if (!passwordValues.current_password) {
      errors.current_password = 'Current password is required';
    }
    if (
      passwordValues.new_password.length < 8 ||
      passwordValues.new_password.length > 128
    ) {
      errors.new_password = 'New password must be between 8 and 128 characters';
    }
    if (passwordValues.confirm_password !== passwordValues.new_password) {
      errors.confirm_password = 'Passwords do not match';
    }

    if (Object.keys(errors).length > 0) {
      setPasswordErrors(errors);
      return;
    }

    setSavingPassword(true);
    setPasswordErrors({});
    setPasswordErrorMsg('');
    setPasswordSuccess('');

    try {
      await changePassword({
        current_password: passwordValues.current_password,
        new_password: passwordValues.new_password,
      });
      setPasswordValues({
        current_password: '',
        new_password: '',
        confirm_password: '',
      });
      setPasswordSuccess('Password updated successfully.');
    } catch (err) {
      const mapped = extractFieldErrors(err);
      if (Object.keys(mapped).length > 0) {
        setPasswordErrors(mapped);
      }
      setPasswordErrorMsg(err.message || 'Unable to update password');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Profile & Settings</h1>
          <p className="page-subtitle">Manage your account preferences and security credentials.</p>
        </div>
      </div>

      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Personal Details</h2>
              <p className="card-subtitle">Keep your target role and location up to date</p>
            </div>
          </div>

          <form className="form-stack" onSubmit={handleProfileSubmit} noValidate>
            {profileErrorMsg ? (
              <div className="alert alert-error" role="alert">
                {profileErrorMsg}
              </div>
            ) : null}
            {profileSuccess ? (
              <div className="alert alert-success" role="status">
                {profileSuccess}
              </div>
            ) : null}

            <div className="form-group">
              <label htmlFor="profile-email" className="label">
                Email Address
              </label>
              <input
                id="profile-email"
                type="email"
                className="input"
                value={user?.email || ''}
                disabled
              />
            </div>

            <div className="form-group">
              <label htmlFor="profile-name" className="label">
                Full Name *
              </label>
              <input
                id="profile-name"
                name="name"
                type="text"
                className="input"
                value={profileValues.name}
                onChange={(e) =>
                  setProfileValues((prev) => ({ ...prev, name: e.target.value }))
                }
                required
              />
              {profileErrors.name ? (
                <span className="form-error">{profileErrors.name}</span>
              ) : null}
            </div>

            <div className="form-group">
              <label htmlFor="profile-target-role" className="label">
                Target Role
              </label>
              <input
                id="profile-target-role"
                name="target_role"
                type="text"
                className="input"
                value={profileValues.target_role}
                onChange={(e) =>
                  setProfileValues((prev) => ({ ...prev, target_role: e.target.value }))
                }
                placeholder="e.g. Full-Stack Engineer"
              />
              {profileErrors.target_role ? (
                <span className="form-error">{profileErrors.target_role}</span>
              ) : null}
            </div>

            <div className="form-group">
              <label htmlFor="profile-location" className="label">
                Location
              </label>
              <input
                id="profile-location"
                name="location"
                type="text"
                className="input"
                value={profileValues.location}
                onChange={(e) =>
                  setProfileValues((prev) => ({ ...prev, location: e.target.value }))
                }
                placeholder="e.g. Seattle, WA"
              />
              {profileErrors.location ? (
                <span className="form-error">{profileErrors.location}</span>
              ) : null}
            </div>

            <div className="form-group">
              <label htmlFor="profile-timezone" className="label">
                Timezone
              </label>
              <select
                id="profile-timezone"
                name="timezone"
                className="select"
                value={useCustomTimezone ? '__custom__' : profileValues.timezone}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__custom__') {
                    setUseCustomTimezone(true);
                  } else {
                    setUseCustomTimezone(false);
                    setProfileValues((prev) => ({ ...prev, timezone: val }));
                  }
                }}
              >
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
                <option value="__custom__">Custom IANA timezone...</option>
              </select>

              {useCustomTimezone ? (
                <input
                  id="profile-timezone-custom"
                  type="text"
                  aria-label="Custom IANA timezone"
                  className="input mt-2"
                  value={profileValues.timezone}
                  onChange={(e) =>
                    setProfileValues((prev) => ({ ...prev, timezone: e.target.value }))
                  }
                  placeholder="e.g. Europe/Paris"
                />
              ) : null}

              <span className="form-hint">
                Used for upcoming interview cutoffs and reminder schedules (active:{' '}
                <span className="mono">{user?.timezone || 'Asia/Kolkata'}</span>).
              </span>
              {profileErrors.timezone ? (
                <span className="form-error">{profileErrors.timezone}</span>
              ) : null}
            </div>

            <div className="flex justify-end">
              <button type="submit" className="btn btn-primary" disabled={savingProfile}>
                {savingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Change Password</h2>
              <p className="card-subtitle">Use a strong password of at least 8 characters</p>
            </div>
          </div>

          <form className="form-stack" onSubmit={handlePasswordSubmit} noValidate>
            {passwordErrorMsg ? (
              <div className="alert alert-error" role="alert">
                {passwordErrorMsg}
              </div>
            ) : null}
            {passwordSuccess ? (
              <div className="alert alert-success" role="status">
                {passwordSuccess}
              </div>
            ) : null}

            <div className="form-group">
              <label htmlFor="current-password" className="label">
                Current Password *
              </label>
              <input
                id="current-password"
                name="current_password"
                type="password"
                autoComplete="current-password"
                className="input"
                value={passwordValues.current_password}
                onChange={(e) =>
                  setPasswordValues((prev) => ({ ...prev, current_password: e.target.value }))
                }
                required
              />
              {passwordErrors.current_password ? (
                <span className="form-error">{passwordErrors.current_password}</span>
              ) : null}
            </div>

            <div className="form-group">
              <label htmlFor="new-password" className="label">
                New Password *
              </label>
              <input
                id="new-password"
                name="new_password"
                type="password"
                autoComplete="new-password"
                className="input"
                value={passwordValues.new_password}
                onChange={(e) =>
                  setPasswordValues((prev) => ({ ...prev, new_password: e.target.value }))
                }
                required
              />
              {passwordErrors.new_password ? (
                <span className="form-error">{passwordErrors.new_password}</span>
              ) : null}
            </div>

            <div className="form-group">
              <label htmlFor="confirm-password" className="label">
                Confirm New Password *
              </label>
              <input
                id="confirm-password"
                name="confirm_password"
                type="password"
                autoComplete="new-password"
                className="input"
                value={passwordValues.confirm_password}
                onChange={(e) =>
                  setPasswordValues((prev) => ({ ...prev, confirm_password: e.target.value }))
                }
                required
              />
              {passwordErrors.confirm_password ? (
                <span className="form-error">{passwordErrors.confirm_password}</span>
              ) : null}
            </div>

            <div className="flex justify-end">
              <button type="submit" className="btn btn-primary" disabled={savingPassword}>
                {savingPassword ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </section>
      </div>

      <section className="card mt-6">
        <div className="card-header">
          <div>
            <h2 className="card-title">Default Resume</h2>
            <p className="card-subtitle">
              Your primary resume for quick reference and job applications
            </p>
          </div>
          <Link to="/documents" className="btn btn-secondary btn-sm">
            Manage in Documents
          </Link>
        </div>

        {defaultResume ? (
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="document-type-badge document-type-resume">Resume</span>
              <span className="document-default-badge">Default</span>
              <span className="font-semibold text-primary">{defaultResume.name}</span>
              <span className="mono text-xs text-muted">
                v{defaultResume.current_version}
                {defaultResume.latestVersion?.original_filename
                  ? ` · ${defaultResume.latestVersion.original_filename}`
                  : ''}
              </span>
            </div>
            <Link to="/documents" className="btn btn-ghost btn-sm">
              Change Default →
            </Link>
          </div>
        ) : (
          <p className="text-sm text-secondary">
            {resumeCount > 0
              ? `You have ${resumeCount} uploaded resume(s), but none is marked as default yet.`
              : 'No default resume uploaded yet.'}{' '}
            <Link to="/documents">Open Documents</Link> to upload or set a default resume.
          </p>
        )}
      </section>
    </div>
  );
}
