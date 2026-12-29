import { useState, useMemo, useEffect, useRef } from 'react';
import { Routes, Route, Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { 
  Search, ChevronRight, BookOpen, Clock, ArrowUp,
  Rocket, Building, Users, UsersRound, FolderKanban, CheckSquare,
  Monitor, Camera, Activity, CalendarClock, MapPin, DollarSign,
  CreditCard, FileText, Briefcase, Settings, Blocks, ShieldCheck, HelpCircle,
  Check, ChevronDown, Loader2
} from 'lucide-react';
import { marked } from 'marked';
import { motion, AnimatePresence } from 'framer-motion';
import HeaderLogo from '../assets/branding/logo-dark.webp';
import { Footer } from '../components/Footer';
import { ContactModal } from '../components/ContactModal';
import '../support.css';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useOfflineBannerClaim } from '../components/ui/offlineBannerScope';

// Use Vite's glob import to get all markdown files
const modules = import.meta.glob('../content/*.md', { query: '?raw', eager: true });

function parseMarkdown(rawContent: string) {
  let title = 'Untitled Document';
  let category = 'Uncategorized';
  // Normalise line endings first: a Windows checkout hands us CRLF, which the
  // frontmatter and alert patterns below (all written against \n) never match,
  // leaving every article Untitled and Uncategorized.
  let content = rawContent.replace(/\r\n/g, '\n');

  const match = content.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (match) {
    const frontmatter = match[1];
    content = match[2];
    
    const titleMatch = frontmatter.match(/title:\s*(.*)/);
    if (titleMatch) title = titleMatch[1].trim();

    const catMatch = frontmatter.match(/category:\s*(.*)/);
    if (catMatch) category = catMatch[1].trim();
  }

  // Pre-process GitHub style alerts for Marked
  content = content.replace(/> \[!NOTE\]\n>([\s\S]*?)(?=\n\n|\n*$)/g, '<div class="alert alert-note"><strong>Note:</strong>$1</div>');
  content = content.replace(/> \[!IMPORTANT\]\n>([\s\S]*?)(?=\n\n|\n*$)/g, '<div class="alert alert-important"><strong>Important:</strong>$1</div>');
  content = content.replace(/> \[!TIP\]\n>([\s\S]*?)(?=\n\n|\n*$)/g, '<div class="alert alert-tip"><strong>Tip:</strong>$1</div>');

  // Also remove the `>` from the captured alert bodies
  content = content.replace(/<div class="alert (.*?)"><strong>(.*?)<\/strong>([\s\S]*?)<\/div>/g, (_match, p1, p2, p3) => {
      const cleanMarkdown = p3.replace(/\n>\s?/g, '\n');
      return `<div class="alert ${p1}"><strong class="alert-title">${p2}</strong>${marked(cleanMarkdown)}</div>`;
  });

  let html = marked(content) as string;
  // Automatically add IDs to h2 tags for the Table of Contents anchor links
  html = html.replace(/<h2>(.*?)<\/h2>/g, (_match, p1) => {
      const id = p1.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      return `<h2 id="${id}">${p1}</h2>`;
  });

  return { title, category, content, html };
}

// eslint-disable-next-line react-refresh/only-export-components
export function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');
}

const articles = Object.keys(modules).map((path) => {
  const mod = modules[path] as any;
  const raw = (mod.default ? mod.default : mod) as string;
  const slug = path.replace('../content/', '').replace('.md', '');
  const { title, category, content, html } = parseMarkdown(raw);
  return { slug, title, category, content, html };
});

const categories = Array.from(new Set(articles.map(a => a.category))).sort();

const categoryMeta: Record<string, { icon: any, desc: string }> = {
  "Getting Started": { icon: Rocket, desc: "Learn how to set up your TrackOwl account and quickly onboard your team." },
  "Organizations": { icon: Building, desc: "Explore team management tools and key TrackOwl features." },
  "Users & Roles": { icon: Users, desc: "Manage members, assign roles, and configure access permissions." },
  "Teams": { icon: UsersRound, desc: "Group your workforce into teams for better reporting and management." },
  "Projects": { icon: FolderKanban, desc: "Organize tasks, track progress, and collaborate efficiently." },
  "Tasks": { icon: CheckSquare, desc: "Create, assign, and monitor tasks across your entire organization." },
  "Time Tracking": { icon: Clock, desc: "Log work hours, manage manual time entry, and track productivity." },
  "Desktop App": { icon: Monitor, desc: "Install and troubleshoot the lightweight tracking application." },
  "Screenshots": { icon: Camera, desc: "Configure screenshot frequency, blurring, and visibility." },
  "Activity & App Usage": { icon: Activity, desc: "Monitor keyboard/mouse activity, app usage, and URLs." },
  "Attendance & Schedules": { icon: CalendarClock, desc: "Streamline scheduling, shifts, and workforce attendance tasks." },
  "Locations & Job Sites": { icon: MapPin, desc: "Track team locations in real time for on-the-go projects." },
  "Financials": { icon: DollarSign, desc: "Review daily totals, payments, and track amounts owed." },
  "Billing & Subscriptions": { icon: CreditCard, desc: "Manage payments, invoices, and billing settings with ease." },
  "Reports": { icon: FileText, desc: "Generate powerful insights with time, activity, and custom reports." },
  "Clients": { icon: Briefcase, desc: "Manage client profiles and assign them to specific projects." },
  "Settings": { icon: Settings, desc: "Configure tracking policies, security, and global preferences." },
  "Integrations": { icon: Blocks, desc: "Connect TrackOwl with your favorite tools and build custom workflows." },
  "Security & Privacy": { icon: ShieldCheck, desc: "Learn about data encryption, GDPR compliance, and privacy policies." }
};

function Layout({ children, search, setSearch }: { children: React.ReactNode; search: string; setSearch: (s: string) => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [isContactOpen, setIsContactOpen] = useState(false);
  const [contactType, setContactType] = useState<'sales' | 'demo' | 'general'>('demo');

  // The contact dialog is the other thing on the help centre that needs the
  // network, so it claims the offline warning too for as long as it is open.
  useOfflineBannerClaim(isContactOpen);

  // Scroll to top on route change
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const searchResults = useMemo(() => {
    if (!search) return [];
    const query = search.toLowerCase();
    
    return articles
      .map(art => {
        let score = 0;
        if (art.title.toLowerCase() === query) score += 100;
        else if (art.title.toLowerCase().startsWith(query)) score += 50;
        else if (art.title.toLowerCase().includes(query)) score += 20;
        else if (art.category.toLowerCase().includes(query)) score += 10;
        else if (art.content.toLowerCase().includes(query)) score += 1;
        return { art, score };
      })
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map(item => item.art)
      .slice(0, 5);
  }, [search]);

  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    const handleScroll = () => setShowScrollTop(window.scrollY > 400);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const isHomePage = location.pathname === '/support' || location.pathname === '/support/';

  return (
    <div className="layout">
      <header className="header">
        {/* Same centred 1400px row the other public page headers use. */}
        <div className="header-inner">
          {/* Back to the main site: on /support itself a link to /support did nothing. */}
          <Link to="/" className="header-logo" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <img src={HeaderLogo} style={{ height: '40px', objectFit: 'contain' }} alt="TrackOwl" />
          </Link>

          {!isHomePage && (
            <div className="search-container" style={{ marginLeft: 'auto' }}>
              <Search className="search-icon" size={18} />
              <input 
                type="text" 
                className="search-input" 
                placeholder="Search documentation..." 
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && searchResults.length > 0 && (
                <div className="search-results-dropdown">
                  {searchResults.map(res => (
                    <div 
                      key={res.slug}
                      className="search-result-item"
                      onClick={() => {
                        setSearch('');
                        navigate(`/support/article/${encodeURIComponent(res.slug)}`);
                      }}
                    >
                      <div className="search-result-title">{res.title}</div>
                      <div className="search-result-category">{res.category}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="content-wrapper" style={{ minHeight: '60vh' }}>
        {children}
      </main>

      {/* FINAL CTA SECTION */}
      <section className="bg-[#001338] py-16 md:py-24 relative z-10 border-b border-white/10 overflow-hidden">
          {/* Background glowing effects, same pair the hero uses */}
          <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-[#002766] blur-[150px] rounded-full pointer-events-none" />
          <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-600/20 blur-[150px] rounded-full pointer-events-none" />

          <div className="mx-auto max-w-[1200px] px-6 lg:px-8 text-center flex flex-col items-center relative z-10">
              <img src={HeaderLogo} className="h-16 object-contain drop-shadow-[0_0_15px_rgba(250,204,21,0.5)] mb-6" alt="TrackOwl" />
              <h2 className="text-4xl md:text-6xl font-extrabold tracking-tight text-white mb-6">Gain complete workforce visibility</h2>
              <p className="text-2xl text-slate-300 font-medium mb-10 max-w-3xl leading-relaxed">
                  Track productivity, improve accountability, and operate with confidence using TrackOwl™.
              </p>

              <div className="flex flex-col sm:flex-row items-center gap-4 mb-8">
                  <button
                      onClick={() => navigate('/signup')}
                      className="group relative overflow-hidden w-full sm:w-auto px-12 py-5 bg-[#facc15] text-[#001338] text-lg font-bold rounded-full shadow-[0_4px_14px_rgba(250,204,21,0.25)] transition-all hover:scale-105 active:scale-95 cursor-pointer">
                      <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: '#eab308' }}><i /></span>
                      <span className="relative z-10 transition-colors duration-300 delay-700">Start free trial</span>
                  </button>
                  <button
                      onClick={() => { setContactType('demo'); setIsContactOpen(true); }}
                      className="group relative overflow-hidden w-full sm:w-auto px-12 py-5 bg-transparent border-2 border-white/20 hover:border-white/40 text-white text-lg font-bold cursor-pointer rounded-full transition-all active:scale-95">
                      <span aria-hidden className="goo-fill" style={{ ['--goo' as string]: 'rgba(255,255,255,0.16)' }}><i /></span>
                      <span className="relative z-10">Schedule a demo</span>
                  </button>
              </div>
              <p className="text-lg font-medium text-slate-400">Built for modern businesses managing remote teams at scale.</p>
          </div>
      </section>

      {/* FOOTER */}
      <Footer onContactClick={() => { setContactType('general'); setIsContactOpen(true); }} />

      {/* Scroll to Top Button, same as the other public pages */}
      <AnimatePresence>
        {showScrollTop && (
          <motion.button
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="fixed bottom-6 right-6 z-[120] p-3.5 rounded-full bg-[#001338] text-[#F7BC00] shadow-2xl hover:bg-[#002766] transition-all hover:scale-110 active:scale-95 border border-white/10 cursor-pointer flex items-center justify-center"
            title="Scroll to Top"
          >
            <ArrowUp className="w-5 h-5" strokeWidth={3} />
          </motion.button>
        )}
      </AnimatePresence>

      <ContactModal 
          isOpen={isContactOpen} 
          onClose={() => setIsContactOpen(false)} 
          initialRequestType={contactType} 
      />
    </div>
  );
}

function ContactBanner() {
    const isOnline = useOnlineStatus();
    const formRef = useRef<HTMLDivElement | null>(null);
    const [formInView, setFormInView] = useState(false);

    /**
     * The offline warning is held back on the help centre until this form is
     * actually in front of someone. Reading an article does not need the
     * network, so the warning at the top of the page only looks like a fault;
     * writing a message that cannot be sent is worth a word of warning before
     * it is typed rather than after.
     *
     * Watched rather than tied to focus so the warning is up while the form is
     * being read, not only once a field has been clicked.
     */
    useEffect(() => {
        const node = formRef.current;
        if (!node || typeof IntersectionObserver === 'undefined') return;

        const observer = new IntersectionObserver(
            ([entry]) => setFormInView(entry.isIntersecting),
            { threshold: 0.2 },
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, []);

    useOfflineBannerClaim(formInView);

    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [company, setCompany] = useState('');
    const [teamSize, setTeamSize] = useState('1-5');
    const [message, setMessage] = useState('');
    const [requestType, setRequestType] = useState('general');
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [requestTypeOpen, setRequestTypeOpen] = useState(false);
    const [teamSizeOpen, setTeamSizeOpen] = useState(false);

    const requestTypeOptions = [
        { value: 'general', label: 'General Inquiry / Support' },
        { value: 'sales', label: 'Talk to Sales' },
        { value: 'demo', label: 'Book / Schedule a Demo' }
    ];

    const teamSizeOptions = [
        { value: '1-5', label: '1-5 members' },
        { value: '6-15', label: '6-15 members' },
        { value: '16-50', label: '16-50 members' },
        { value: '51-200', label: '51-200 members' },
        { value: '200+', label: '200+ members' }
    ];

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);

        try {
            const rawKey = import.meta.env.VITE_WEB3FORMS_ACCESS_KEY;
            const cleanKey = (rawKey || '').trim();
            
            if (!cleanKey) {
                throw new Error("Access Key configuration missing. Please report this to support@trackowl.io");
            }

            const response = await fetch("https://api.web3forms.com/submit", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Accept: "application/json"
                },
                body: JSON.stringify({
                    access_key: cleanKey,
                    name: name,
                    email: email,
                    subject: `TrackOwl Support/Lead (${requestType}): ${name} (${company || 'No Company'})`,
                    to: "nash@digireps.co",
                    from_name: "TrackOwl Support System",
                    message: `You have received a new support contact submission from TrackOwl Help Center.

Request Type: ${requestTypeOptions.find(o => o.value === requestType)?.label}
Name: ${name}
Email: ${email}
Company: ${company || 'N/A'}
Team Size: ${teamSize}

Message:
${message}`
                })
            });

            const web3Data = await response.json();

            if (!response.ok || !web3Data.success) {
                throw new Error(web3Data.message || "Failed to submit request.");
            }

            setSuccess(true);
        } catch (err: any) {
            console.error("Submission failed:", err);
            setError(err.message || "Something went wrong. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="support-form-container" ref={formRef}>
            <div className="support-form-header">
                <div>
                    <h3 className="support-form-title" style={{ color: '#ffffff' }}>Contact TrackOwl</h3>
                    <p className="support-form-subtitle">We'll get back to you shortly</p>
                </div>
            </div>

            {success ? (
                <div className="support-form-success">
                    <div className="success-icon-wrapper">
                        <Check className="success-check-icon" strokeWidth={3} />
                    </div>
                    <h4 className="success-title">Thank you!</h4>
                    <p className="success-desc">
                        Your details have been submitted. A TrackOwl support representative will email you at <span className="success-email-highlight">{email}</span> shortly.
                    </p>
                    <button
                        type="button"
                        onClick={() => {
                            setSuccess(false);
                            setName('');
                            setEmail('');
                            setCompany('');
                            setTeamSize('1-5');
                            setMessage('');
                        }}
                        className="support-form-reset-btn"
                    >
                        Send Another Message
                    </button>
                </div>
            ) : (
                <form onSubmit={handleSubmit} className="support-form-body">
                    {error && (
                        <div className="support-form-error">
                            {error}
                        </div>
                    )}

                    <div className="support-form-row">
                        <div className="support-form-field">
                            <label className="support-form-label">Request Type</label>
                            <div className="support-dropdown-wrapper">
                                <button
                                    type="button"
                                    onClick={() => setRequestTypeOpen(!requestTypeOpen)}
                                    className="support-dropdown-trigger"
                                >
                                    <span>{requestTypeOptions.find(o => o.value === requestType)?.label || 'Select request type'}</span>
                                    <ChevronDown className={`support-dropdown-chevron ${requestTypeOpen ? 'rotate-180' : ''}`} />
                                </button>
                                {requestTypeOpen && (
                                    <>
                                        <div className="support-dropdown-backdrop" onClick={() => setRequestTypeOpen(false)} />
                                        <div className="support-dropdown-menu">
                                            {requestTypeOptions.map((opt) => (
                                                <button
                                                    key={opt.value}
                                                    type="button"
                                                    onClick={() => {
                                                        setRequestType(opt.value);
                                                        setRequestTypeOpen(false);
                                                    }}
                                                    className={`support-dropdown-item ${requestType === opt.value ? 'active' : ''}`}
                                                >
                                                    {opt.label}
                                                </button>
                                            ))}
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="support-form-grid">
                        <div className="support-form-field">
                            <label className="support-form-label">Full Name</label>
                            <input
                                type="text"
                                required
                                placeholder="John Doe"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                className="support-form-input"
                            />
                        </div>

                        <div className="support-form-field">
                            <label className="support-form-label">Business Email</label>
                            <input
                                type="email"
                                required
                                placeholder="john@company.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className="support-form-input"
                            />
                        </div>
                    </div>

                    <div className="support-form-grid">
                        <div className="support-form-field">
                            <label className="support-form-label">Company Name</label>
                            <input
                                type="text"
                                placeholder="Acme Corp"
                                value={company}
                                onChange={(e) => setCompany(e.target.value)}
                                className="support-form-input"
                            />
                        </div>

                        <div className="support-form-field">
                            <label className="support-form-label">Team Size</label>
                            <div className="support-dropdown-wrapper">
                                <button
                                    type="button"
                                    onClick={() => setTeamSizeOpen(!teamSizeOpen)}
                                    className="support-dropdown-trigger"
                                >
                                    <span>{teamSizeOptions.find(o => o.value === teamSize)?.label || 'Select team size'}</span>
                                    <ChevronDown className={`support-dropdown-chevron ${teamSizeOpen ? 'rotate-180' : ''}`} />
                                </button>
                                {teamSizeOpen && (
                                    <>
                                        <div className="support-dropdown-backdrop" onClick={() => setTeamSizeOpen(false)} />
                                        <div className="support-dropdown-menu">
                                            {teamSizeOptions.map((opt) => (
                                                <button
                                                    key={opt.value}
                                                    type="button"
                                                    onClick={() => {
                                                        setTeamSize(opt.value);
                                                        setTeamSizeOpen(false);
                                                    }}
                                                    className={`support-dropdown-item ${teamSize === opt.value ? 'active' : ''}`}
                                                >
                                                    {opt.label}
                                                </button>
                                            ))}
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="support-form-field">
                        <label className="support-form-label">Your Message</label>
                        <textarea
                            required
                            rows={4}
                            placeholder="Describe what you're looking for..."
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                            className="support-form-textarea"
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={loading || !isOnline}
                        className="support-form-submit-btn"
                    >
                        <span aria-hidden className="goo-fill"><i /></span>
                        <span className="submit-label">
                            {loading ? (
                                <>
                                    <Loader2 className="animate-spin w-5 h-5 mr-2" />
                                    Submitting...
                                </>
                            ) : (
                                'Submit Request'
                            )}
                        </span>
                    </button>
                </form>
            )}
        </div>
    );
}

function FAQsAccordion() {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const faqs = [
    {
      q: "Why is the desktop app asking for Screen Recording permission?",
      a: "On macOS, TrackOwl uses the system's built-in screen capture to take periodic screenshots during your active tracked sessions, and macOS requires permission for it. Grant it in System Settings → Privacy & Security → Screen Recording. Windows does not ask for this."
    },
    {
      q: "How does offline tracking work?",
      a: "If you lose connection, TrackOwl keeps recording time, activity levels, and queueing screenshots locally in a secure SQLite database on your device. Once you're back online, it syncs everything automatically to the cloud."
    },
    {
      q: "Is my tracking data secure?",
      a: "Yes. All data transmitted between the desktop app and our servers is encrypted in transit over HTTPS/TLS. Data at rest is stored in secure, isolated databases. We do not track keystrokes (only counts)."
    },
    {
      q: "How do I update the application?",
      a: "TrackOwl updates itself. When a new version is published the app offers it to you in a dialog and installs it once you accept. You can also download the current build again from the Download section of our website."
    },
    {
      q: "How do I cancel my subscription or delete my account?",
      a: "Open Settings → Billing & Plans in the dashboard. Billing is Owner-only, so if you cannot see it, ask the workspace Owner. To permanently delete your account and all associated logs, email contact@trackowl.io."
    }
  ];

  return (
    <div className="faq-section">
      <h2 className="faq-title">Frequently Asked Questions</h2>
      <div className="faq-accordion">
        {faqs.map((faq, index) => {
          const isOpen = openIndex === index;
          return (
            <div key={index} className={`faq-item ${isOpen ? 'open' : ''}`}>
              <button 
                type="button" 
                onClick={() => setOpenIndex(isOpen ? null : index)} 
                className="faq-question"
              >
                <span>{faq.q}</span>
                <ChevronDown className="faq-chevron" />
              </button>
              {isOpen && (
                <div className="faq-answer">
                  <p>{faq.a}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function HomePageView({ search, setSearch }: { search: string; setSearch: (s: string) => void }) {
  const navigate = useNavigate();

  const searchResults = useMemo(() => {
    if (!search) return [];
    const query = search.toLowerCase();
    
    return articles
      .map(art => {
        let score = 0;
        if (art.title.toLowerCase() === query) score += 100;
        else if (art.title.toLowerCase().startsWith(query)) score += 50;
        else if (art.title.toLowerCase().includes(query)) score += 20;
        else if (art.category.toLowerCase().includes(query)) score += 10;
        else if (art.content.toLowerCase().includes(query)) score += 1;
        return { art, score };
      })
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map(item => item.art)
      .slice(0, 5);
  }, [search]);

  return (
    <div className="home-page-wrapper">
      <div className="home-hero-banner">
        <div aria-hidden className="home-hero-glow"><span /><span /></div>
        <div className="home-hero-banner-content animate-fade-in">
          <h1 className="home-hero-title">TrackOwl Support</h1>
          <p className="home-hero-subtitle">Find help, articles, and step-by-step guides for everything TrackOwl.</p>
          
          <div className="hero-search-wrapper">
            <Search className="hero-search-icon" size={20} />
            <input 
              type="text" 
              className="hero-search-input" 
              placeholder="Search our knowledge base, categories, guides..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && searchResults.length > 0 && (
              <div className="hero-search-results">
                {searchResults.map(res => (
                  <div 
                    key={res.slug}
                    className="hero-search-result-item"
                    onClick={() => {
                      setSearch('');
                      navigate(`/support/article/${encodeURIComponent(res.slug)}`);
                    }}
                  >
                    <div className="hero-search-result-title">{res.title}</div>
                    <div className="hero-search-result-category">{res.category}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="support-container animate-fade-in">
        <div className="category-grid" style={{ marginBottom: '5rem' }}>
          {categories.map(cat => {
            const meta = categoryMeta[cat] || { icon: HelpCircle, desc: "Explore documentation and guides for this module." };
            const Icon = meta.icon;
            return (
              <Link key={cat} to={`/support/category/${slugify(cat)}`} className="category-card">
                <div className="category-icon-wrapper">
                  <Icon size={24} className="category-icon" />
                </div>
                <h3 className="category-card-title">{cat}</h3>
                <p className="category-card-desc">{meta.desc}</p>
              </Link>
            );
          })}
        </div>

        

        <FAQsAccordion />

        <div className="contact-section-wrapper">
          <div className="contact-section-grid">
            <div className="contact-info-col">
              <h2 className="contact-info-title">Need direct assistance?</h2>
              <p className="contact-info-desc">
                Can't find what you are looking for in our documentation? Contact our dedicated support team, schedule a live demo, or talk directly to our sales department.
              </p>
              
              <div className="contact-info-cards">
                <div className="contact-info-card">
                  <div className="contact-info-card-icon">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h4>Email Support</h4>
                    <p>Send us an email at <a href="mailto:contact@trackowl.io">contact@trackowl.io</a></p>
                  </div>
                </div>
                
                <div className="contact-info-card">
                  <div className="contact-info-card-icon">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <h4>Response Time</h4>
                    <p>Average response time is under 2 hours during business days.</p>
                  </div>
                </div>
              </div>
            </div>
            
            <div className="contact-form-col">
              <ContactBanner />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function CategoryPageView() {
  const { cat } = useParams();
  const categoryName = categories.find(c => slugify(c) === cat) || decodeURIComponent(cat || '');
  const categoryArticles = articles.filter(a => a.category === categoryName);

  if (!categoryArticles.length) {
    return (
      <div className="not-found">
        <h2>Category not found</h2>
        <Link to="/support" className="btn-primary">Return to Home</Link>
      </div>
    );
  }

  return (
    <div className="category-page animate-fade-in">
      <div className="category-breadcrumbs">
        <Link to="/support">Help center</Link>
        <ChevronRight size={14} />
        <span>{categoryName}</span>
      </div>

      <h1 className="category-page-title">{categoryName}</h1>

      <div className="article-list-grid">
        {categoryArticles.map(a => (
          <Link key={a.slug} to={`/support/article/${encodeURIComponent(a.slug)}`} className="article-list-item">
             <BookOpen size={16} className="article-list-icon" />
             <span>{a.title}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function ArticlePageView() {
  const { slug } = useParams();
  const decodedSlug = decodeURIComponent(slug || '');
  const article = articles.find(a => a.slug === decodedSlug);

  if (!article) {
    return (
      <div className="not-found">
        <h2>Article not found</h2>
        <p>The document you're looking for might have been moved or deleted.</p>
        <Link to="/support" className="btn-primary">Return to Home</Link>
      </div>
    );
  }

  return (
    <div className="article-page animate-fade-in">
      <div className="article-hero">
        <div className="article-container">
          <div className="article-breadcrumbs">
            <Link to="/support">Help center</Link>
            <ChevronRight size={14} />
            <Link to={`/support/category/${slugify(article.category)}`}>{article.category}</Link>
            <ChevronRight size={14} />
            <span>{article.title}</span>
          </div>
          <h1 className="article-title">{article.title}</h1>
        </div>
      </div>

      <div className="article-container article-split">
        <div className="article-main">
          <div 
            className="article-content"
            dangerouslySetInnerHTML={{ __html: article.html as string }} 
          />
        </div>
        
      </div>
    </div>
  );
}

export function SupportPage() {
  const [search, setSearch] = useState('');

  return (
    <Layout search={search} setSearch={setSearch}>
      <Routes>
        <Route path="/" element={<HomePageView search={search} setSearch={setSearch} />} />
        <Route path="/category/:cat" element={<CategoryPageView />} />
        <Route path="/article/:slug" element={<ArticlePageView />} />
      </Routes>
    </Layout>
  );
}
