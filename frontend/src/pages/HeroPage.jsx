import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import heroSculpture from '../assets/hero-sculpture.png';
import '../styles/hero.css';

const PANEL_CONTENT = {
  features: {
    kicker: 'Core Platform',
    title: 'Built for Focused Job Searches',
    description:
      'Job Track Pro unifies every stage of your application lifecycle inside a private, structured workspace.',
    items: [
      {
        title: 'Pipeline & Kanban Board',
        detail: 'Track applications from Saved through Offer with instant status transitions and history logs.',
      },
      {
        title: 'Interview Calendar & Prep',
        detail: 'Schedule phone, video, technical, HR, and final rounds with checklists and interviewer notes.',
      },
      {
        title: 'Resumes, Contacts & Exports',
        detail: 'Versioned resume library, recruiter CRM follow-ups, smart reminders, and CSV/PDF reports.',
      },
    ],
  },
  workflow: {
    kicker: 'Quick Walkthrough',
    title: 'Watch How Job Track Pro Works',
    description:
      'Go from tracking scattered bookmarks to a measurable, calendar-driven job search in minutes.',
    items: [
      {
        title: '1. Capture Every Role',
        detail: 'Add company, compensation range, work mode, and attach your tailored resume version.',
      },
      {
        title: '2. Stay Ahead of Follow-Ups',
        detail: 'Automatic 5-day follow-up alerts and interview thank-you reminders surface in your inbox.',
      },
      {
        title: '3. Measure Conversion Rates',
        detail: 'Monitor response rate, interview velocity, and stage breakdowns across live analytics.',
      },
    ],
  },
  demo: {
    kicker: 'Presentation Demo Access',
    title: 'Try With Sample Data or Register',
    description:
      'Sign in immediately using the pre-seeded candidate workspace or create your own personal account.',
    items: [
      {
        title: 'Candidate Demo Credentials',
        detail: 'demo.candidate@jobtrack.local  •  DemoTrack#2026',
      },
      {
        title: 'Admin Demo Credentials',
        detail: 'demo.admin@jobtrack.local  •  AdminTrack#2026',
      },
      {
        title: 'Live Account Isolation',
        detail: 'Registering a new account creates a clean, private pipeline isolated to your user profile.',
      },
    ],
  },
};

export function HeroPage() {
  const { isAuthenticated } = useAuth();
  const [activeModal, setActiveModal] = useState(null);

  useEffect(() => {
    if (!activeModal) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setActiveModal(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModal]);

  const modalData = activeModal ? PANEL_CONTENT[activeModal] : null;

  return (
    <main className="jt-hero-stage" aria-label="Job Track Pro Welcome">
      {/* Subtle 3D silhouette echo behind the framed dark-plum canvas */}
      <img
        src={heroSculpture}
        alt=""
        aria-hidden="true"
        className="jt-hero-outer-echo"
      />

      <section className="jt-hero-frame">
        {/* Heavily blurred enlarged copy of the same 3D ribbon shape */}
        <div className="jt-hero-backdrop-blur" aria-hidden="true">
          <img
            src={heroSculpture}
            alt=""
            className="jt-hero-backdrop-img"
          />
        </div>
        <div className="jt-hero-vignette" aria-hidden="true" />

        {/* Top navigation + Sign Up / Sign In pill toggle */}
        <header className="jt-hero-header">
          <nav className="jt-hero-nav" aria-label="Primary navigation">
            <button
              type="button"
              className={`jt-hero-nav-btn ${activeModal === null ? 'is-active' : ''}`}
              onClick={() => {
                setActiveModal(null);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              Home
            </button>
            <button
              type="button"
              className={`jt-hero-nav-btn ${activeModal === 'features' ? 'is-active' : ''}`}
              onClick={() => setActiveModal('features')}
            >
              Features
            </button>
            <button
              type="button"
              className={`jt-hero-nav-btn ${activeModal === 'workflow' ? 'is-active' : ''}`}
              onClick={() => setActiveModal('workflow')}
            >
              Workflow
            </button>
            <button
              type="button"
              className={`jt-hero-nav-btn ${activeModal === 'demo' ? 'is-active' : ''}`}
              onClick={() => setActiveModal('demo')}
            >
              Demo
            </button>
          </nav>

          <div className="jt-auth-pill-group" role="group" aria-label="Account access">
            {isAuthenticated ? (
              <>
                <Link to="/dashboard" className="jt-auth-pill-item jt-auth-pill-item--primary">
                  Dashboard
                </Link>
                <Link to="/applications" className="jt-auth-pill-item jt-auth-pill-item--secondary">
                  Pipeline
                </Link>
              </>
            ) : (
              <>
                <Link to="/register" className="jt-auth-pill-item jt-auth-pill-item--primary">
                  Sign Up
                </Link>
                <Link to="/login" className="jt-auth-pill-item jt-auth-pill-item--secondary">
                  Sign In
                </Link>
              </>
            )}
          </div>
        </header>

        {/* Center hero band: vertical year, 3D sculpture behind foreground headline, icon rail */}
        <div className="jt-hero-center-band">
          <span className="jt-hero-year" aria-label="Release year 2026">
            2026
          </span>

          <div className="jt-hero-display-stack">
            <div className="jt-hero-sculpture-wrap">
              <img
                src={heroSculpture}
                alt="Iridescent 3D liquid glass sculpture floating behind JobTrack"
                className="jt-hero-sculpture-img"
              />
            </div>
            <h1 className="jt-hero-wordmark">JOBTRACK</h1>
          </div>

          <div className="jt-hero-social-rail" aria-label="Quick previews">
            <button
              type="button"
              className="jt-hero-social-btn"
              aria-label="Explore platform features"
              title="Features"
              onClick={() => setActiveModal('features')}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="3" />
                <path d="M9 4v16" />
                <path d="M15 4v16" />
              </svg>
            </button>
            <button
              type="button"
              className="jt-hero-social-btn"
              aria-label="View workflow overview"
              title="Workflow"
              onClick={() => setActiveModal('workflow')}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="5" width="18" height="16" rx="3" />
                <path d="M16 3v4M8 3v4M3 10h18" />
              </svg>
            </button>
            <button
              type="button"
              className="jt-hero-social-btn"
              aria-label="View demo credentials"
              title="Demo Access"
              onClick={() => setActiveModal('demo')}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="8" r="4" />
                <path d="M5 20a7 7 0 0 1 14 0" />
              </svg>
            </button>
          </div>
        </div>

        {/* Bottom row: About blurb + frosted glass Watch A Tutorial tab */}
        <footer className="jt-hero-footer">
          <div className="jt-hero-about">
            <div className="jt-hero-about-eyebrow">
              <span className="jt-hero-about-dot" aria-hidden="true" />
              <span>About Pro</span>
            </div>
            <p className="jt-hero-about-copy">
              We organize every application, interview, and offer in one calm workspace
            </p>
          </div>

          <button
            type="button"
            className="jt-tutorial-tab"
            onClick={() => setActiveModal('workflow')}
          >
            <span>Watch A Tutorial</span>
            <span className="jt-ring-holder" aria-hidden="true">
              <span className="jt-ring-inner">
                <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor">
                  <path d="M4.5 3.2v9.6a.6.6 0 0 0 .92.5l7.4-4.8a.6.6 0 0 0 0-1l-7.4-4.8a.6.6 0 0 0-.92.5Z" />
                </svg>
              </span>
            </span>
          </button>
        </footer>
      </section>

      {modalData ? (
        <div
          className="jt-hero-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setActiveModal(null);
            }
          }}
        >
          <div
            className="jt-hero-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="jt-hero-modal-title"
          >
            <div className="jt-hero-modal-top">
              <div>
                <div className="jt-hero-modal-kicker">{modalData.kicker}</div>
                <h2 id="jt-hero-modal-title" className="jt-hero-modal-title">
                  {modalData.title}
                </h2>
              </div>
              <button
                type="button"
                className="jt-hero-modal-close"
                aria-label="Close modal"
                onClick={() => setActiveModal(null)}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            <p className="jt-hero-modal-body">{modalData.description}</p>

            <ul className="jt-hero-modal-list">
              {modalData.items.map((item) => (
                <li key={item.title} className="jt-hero-modal-item">
                  <strong>{item.title}</strong>
                  <span>{item.detail}</span>
                </li>
              ))}
            </ul>

            <div className="jt-hero-modal-actions">
              <button
                type="button"
                className="jt-hero-ghost-btn"
                onClick={() => setActiveModal(null)}
              >
                Close
              </button>
              <Link
                to={isAuthenticated ? '/dashboard' : '/login'}
                className="jt-auth-pill-item jt-auth-pill-item--primary"
              >
                {isAuthenticated ? 'Open Dashboard' : 'Sign In to Workspace'}
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
