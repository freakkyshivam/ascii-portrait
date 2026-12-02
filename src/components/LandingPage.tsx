import React, { useEffect, useRef, useState } from 'react';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { InteractiveShowcase } from './InteractiveShowcase';

interface LandingPageProps {
  onLaunchApp: () => void;
}

const GITHUB_REPO_URL = 'https://github.com/freakkyshivam/ascii-portrait';
const DEVELOPER_GITHUB_URL = 'https://github.com/freakkyshivam';
const DEVELOPER_X_URL = 'https://x.com/freakkyshivam';
const DEVELOPER_PORTFOLIO_URL = 'https://freakkyshivam.in';
const DEMO_IMAGE_PATH = '/images/ascii-portrait-demo.png';
const ORIGINAL_IMAGE_PATH = '/GettyImages-619546914.jpg';

const IMPLEMENTED_FEATURES = [
  {
    title: 'Image to ASCII conversion',
    description:
      'Samples uploaded JPG, PNG, or WEBP photographs onto a proportional monospace character grid with automatic background removal or full-scene mode.',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M7 8h4M7 12h10M7 16h6" />
      </svg>
    ),
  },
  {
    title: 'Original colour preservation',
    description:
      'Retains sampled RGB values using luminance-ratio tone mapping, adjustable brightness, contrast, gamma, and 3×3 local detail enhancement.',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    ),
  },
  {
    title: 'Multiple character sets',
    description:
      'Switch between Full ASCII, Alphanumeric + Symbols, Classic Portrait, Minimal Punctuation, or enter a custom character ramp.',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="M4 7h16M4 12h10M4 17h13" />
      </svg>
    ),
  },
  {
    title: 'Interactive magnification',
    description:
      'Move your cursor or finger across the artwork to smoothly enlarge nearby characters within an adjustable circular radius.',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <circle cx="11" cy="11" r="7" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
    ),
  },
  {
    title: 'Animated artwork',
    description:
      'Live workspace and viewer animations include radial reveal, cursor ripples, shimmer, plus eye blinking, gaze tracking, hair sway, and breathing when a face is detected.',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <polygon points="5 3 19 12 5 21 5 3" />
      </svg>
    ),
  },
  {
    title: 'Fullscreen viewer',
    description:
      'Open your data-driven artwork in a dedicated uncropped viewer tab with Play/Pause, Replay, Fullscreen, and PNG frame export.',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <polyline points="15 3 21 3 21 9" />
        <polyline points="9 21 3 21 3 15" />
        <line x1="21" y1="3" x2="14" y2="10" />
        <line x1="3" y1="21" x2="10" y2="14" />
      </svg>
    ),
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Upload your image.',
    description:
      'Select or drop a JPG, PNG, or WEBP file locally in your browser. Remove the background automatically or keep the full image for landscapes and scenes.',
  },
  {
    step: '02',
    title: 'Generate colourful ASCII artwork.',
    description:
      'Reconstruct the image on a pure black canvas and fine-tune character size, spacing, brightness, contrast, gamma, and ASCII ramp in real time.',
  },
  {
    step: '03',
    title: 'Explore and interact with your creation.',
    description:
      'Hover to magnify characters, trigger click ripples, open the fullscreen interactive viewer, and download your artwork as a high-resolution PNG.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onLaunchApp }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const scrollProgressRef = useRef<HTMLDivElement>(null);
  const heroVisualRef = useRef<HTMLDivElement>(null);

  // Scroll progress indicator + subtle hero artwork parallax (rAF-throttled, zero React re-renders)
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId: number | null = null;

    const updateScrollEffects = () => {
      rafId = null;
      const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      const progress = docHeight > 0 ? Math.min(1, Math.max(0, scrollTop / docHeight)) : 0;

      if (scrollProgressRef.current) {
        scrollProgressRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
      }

      if (heroVisualRef.current) {
        if (prefersReduced || document.fullscreenElement) {
          heroVisualRef.current.style.transform = '';
        } else {
          // Subtle downward parallax (max +22px) across first ~600px of scroll
          const offset = Math.min(22, Math.max(0, scrollTop * 0.04));
          heroVisualRef.current.style.transform = `translate3d(0, ${offset.toFixed(2)}px, 0)`;
        }
      }
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(updateScrollEffects);
      }
    };

    updateScrollEffects();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    document.addEventListener('fullscreenchange', onScroll);

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('fullscreenchange', onScroll);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
    };
  }, []);

  // Viewport scroll reveal animations with staggered delays and fail-safe fallback
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (nodes.length === 0) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const revealAll = () => {
      nodes.forEach((el) => el.classList.add('is-visible'));
    };

    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      revealAll();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.1, rootMargin: '0px 0px -24px 0px' },
    );

    nodes.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.95) {
        el.classList.add('is-visible');
      } else {
        observer.observe(el);
      }
    });

    // Fail-safe fallback so no section ever remains invisible
    const fallbackTimer = window.setTimeout(() => {
      nodes.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight * 1.15) {
          el.classList.add('is-visible');
        }
      });
    }, 1800);

    return () => {
      window.clearTimeout(fallbackTimer);
      observer.disconnect();
    };
  }, []);

  const handleNavClick = () => {
    setMenuOpen(false);
  };

  const handleBackToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div id="top" className="landing-shell">
      <header className="landing-nav-wrap">
        <div className="scroll-progress-track" aria-hidden="true">
          <div ref={scrollProgressRef} className="scroll-progress-bar" />
        </div>
        <nav className="landing-nav" aria-label="Primary navigation">
          <a href="#top" className="landing-brand" onClick={handleNavClick}>
            <span className="landing-brand-mark" aria-hidden="true">
              @#
            </span>
            <span>ASCII Portrait</span>
          </a>

          <button
            type="button"
            className="landing-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="landing-nav-links"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <span />
            <span />
          </button>

          <div
            id="landing-nav-links"
            className={`landing-nav-links${menuOpen ? ' is-open' : ''}`}
          >
            <a href="#top" className="landing-nav-link" onClick={handleNavClick}>
              Home
            </a>
            <a href="#about" className="landing-nav-link" onClick={handleNavClick}>
              About
            </a>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="landing-nav-link"
              onClick={handleNavClick}
            >
              GitHub
            </a>
            <button
              type="button"
              className="btn btn-accent landing-nav-cta"
              onClick={() => {
                setMenuOpen(false);
                onLaunchApp();
              }}
            >
              Try Now
            </button>
          </div>
        </nav>
      </header>

      <main>
        {/* Split Hero with Large Interactive Artwork Showcase */}
        <section className="landing-section landing-hero-split" aria-labelledby="hero-heading">
          <div className="hero-copy-col">
            <p className="landing-eyebrow">Client-Side Interactive Typography</p>
            <h1 id="hero-heading" className="landing-hero-title">
              Turn images into living ASCII art.
            </h1>
            <p className="landing-hero-desc">
              Transform ordinary photographs into colourful, interactive character-based
              artwork. Upload an image, explore its ASCII transformation and interact
              with every character.
            </p>
            <div className="landing-hero-actions">
              <button
                type="button"
                className="btn btn-accent btn-lg hero-primary-cta"
                onClick={onLaunchApp}
              >
                Try ASCII Portrait
                <span aria-hidden="true">→</span>
              </button>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-lg"
              >
                Explore on GitHub
              </a>
            </div>
          </div>

          <div ref={heroVisualRef} className="hero-visual-col">
            <InteractiveShowcase
              src={DEMO_IMAGE_PATH}
              alt="Colourful ASCII Portrait generated from a photograph against a black background"
              onLaunchApp={onLaunchApp}
            />
            <blockquote className="hero-quote">
              &ldquo;Behind every character, there&apos;s a little piece of{' '}
              <span className="hero-quote-accent">art</span>.&rdquo;
            </blockquote>
          </div>
        </section>

        {/* Interactive Before / After Comparison */}
        <section
          className="landing-section reveal-block"
          data-reveal
          aria-labelledby="compare-heading"
        >
          <div className="compare-layout">
            <div className="compare-copy">
              <span className="landing-kicker">Comparison</span>
              <h2 id="compare-heading" className="landing-section-title">
                Original photograph to coloured characters
              </h2>
              <p className="compare-desc">
                Drag the divider across the portrait to compare the source photograph
                against its reconstructed ASCII typography. Skin tones, hair highlights,
                and shading remain aligned directly to the subject.
              </p>
            </div>

            <BeforeAfterSlider
              beforeSrc={ORIGINAL_IMAGE_PATH}
              afterSrc={DEMO_IMAGE_PATH}
              beforeAlt="Original source portrait photograph"
              afterAlt="Generated colourful ASCII Portrait artwork"
            />
          </div>
        </section>

        {/* Interactive Features */}
        <section
          id="features"
          className="landing-section reveal-block"
          data-reveal
          aria-labelledby="features-heading"
        >
          <div className="landing-section-head">
            <span className="landing-kicker">Capabilities</span>
            <h2 id="features-heading" className="landing-section-title">
              Built for detail and interaction
            </h2>
          </div>

          <div className="features-grid">
            {IMPLEMENTED_FEATURES.map((feature, index) => (
              <article
                key={feature.title}
                className="feature-card reveal-stagger"
                style={{ '--stagger': index } as React.CSSProperties}
              >
                <div className="feature-icon" aria-hidden="true">
                  {feature.icon}
                </div>
                <h3 className="feature-title">{feature.title}</h3>
                <p className="feature-desc">{feature.description}</p>
              </article>
            ))}
          </div>
        </section>

        {/* How It Works */}
        <section
          id="how-it-works"
          className="landing-section reveal-block"
          data-reveal
          aria-labelledby="workflow-heading"
        >
          <div className="landing-section-head">
            <span className="landing-kicker">Workflow</span>
            <h2 id="workflow-heading" className="landing-section-title">
              How it works
            </h2>
          </div>

          <ol className="steps-grid">
            {WORKFLOW_STEPS.map((item, index) => (
              <li
                key={item.step}
                className="step-card reveal-stagger"
                style={{ '--stagger': index } as React.CSSProperties}
              >
                <span className="step-number">{item.step}</span>
                <h3 className="step-title">{item.title}</h3>
                <p className="step-desc">{item.description}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* About */}
        <section
          id="about"
          className="landing-section landing-about reveal-block"
          data-reveal
          aria-labelledby="about-heading"
        >
          <div className="about-panel">
            <span className="landing-kicker">About</span>
            <h2 id="about-heading" className="landing-section-title">
              Image processing meets live typography
            </h2>
            <p className="about-copy">
              ASCII Portrait is a project exploring the intersection of image processing,
              typography, Canvas rendering, and interactive web experiences. Everything
              runs locally inside your browser—from background removal and facial
              landmark detection to colour-preserving character rendering and real-time
              pointer interactions.
            </p>
          </div>
        </section>
        {/* Developer */}
        <section
          id="developer"
          className="landing-section landing-developer reveal-block"
          data-reveal
          aria-labelledby="developer-heading"
        >
          <div className="developer-panel">
            <div className="developer-main">
              <span className="developer-badge">Built by</span>
              <h2 id="developer-heading" className="developer-name">
                Shivam Chaudhary
              </h2>
              <p className="developer-bio">
                Built to explore how ordinary photographs can be transformed into living,
                colour-accurate typography on the web—combining client-side background
                segmentation, facial landmark detection, and responsive Canvas rendering
                without sacrificing the warmth and detail of the original image.
              </p>
            </div>

            <div className="developer-links" aria-label="Developer links">
              <a
                href={DEVELOPER_PORTFOLIO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="social-pill"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="2" y1="12" x2="22" y2="12" />
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                </svg>
                <span>freakkyshivam.in</span>
              </a>

              <a
                href={DEVELOPER_GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="social-pill"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
                </svg>
                <span>GitHub</span>
              </a>

              <a
                href={DEVELOPER_X_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="social-pill"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
                <span>X</span>
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div className="landing-footer-left">
            <span className="landing-footer-brand">ASCII Portrait</span>
            <span className="landing-footer-sep" aria-hidden="true">•</span>
            <span className="landing-footer-copy">
              Built by Shivam Chaudhary
            </span>
            <span className="landing-footer-sep" aria-hidden="true">•</span>
            <span className="landing-footer-copy">
              © {new Date().getFullYear()}
            </span>
          </div>
          <div className="landing-footer-links">
            <a
              href={DEVELOPER_GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="landing-nav-link"
            >
              GitHub
            </a>
            <a
              href={DEVELOPER_X_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="landing-nav-link"
            >
              X
            </a>
            <button
              type="button"
              className="landing-footer-top-btn"
              onClick={handleBackToTop}
            >
              Back to top ↑
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
