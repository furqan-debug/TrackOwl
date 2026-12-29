import { useNavigate, Link } from 'react-router-dom';
import HeaderLogo from '../assets/branding/logo-dark.webp';
import blogFooterLinks from '../data/blogFooterLinks.json';

interface FooterProps {
    /** Opens the page's contact dialog. Without it, Contact stays a mailto link. */
    onContactClick?: () => void;
}

export function Footer({ onContactClick }: FooterProps = {}) {
    const navigate = useNavigate();

    const handleAnchorClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
        e.preventDefault();
        if (path.startsWith('#')) {
            // If we are not on the landing page, navigate to home first with the hash
            if (window.location.pathname !== '/') {
                navigate('/' + path);
            } else {
                const element = document.getElementById(path.substring(1));
                if (element) {
                    element.scrollIntoView({ behavior: 'smooth' });
                }
            }
        } else {
            navigate(path);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };

    return (
        <footer className="bg-[#001338] pt-20 pb-10 relative z-10">
            <div className="mx-auto max-w-[1440px] xl:max-w-[1520px] px-6 lg:px-12">
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-10 lg:gap-8 mb-16">
                    <div>
                        <h4 className="text-white font-bold mb-6 tracking-wide">Product</h4>
                        <ul className="space-y-4 text-sm text-slate-400">
                            <li><a href="#features" onClick={(e) => handleAnchorClick(e, '#features')} className="hover:text-white transition-colors">Features</a></li>
                            <li><a href="#pricing" onClick={(e) => handleAnchorClick(e, '#pricing')} className="hover:text-white transition-colors">Pricing</a></li>
                            <li><a href="#security" onClick={(e) => handleAnchorClick(e, '#security')} className="hover:text-white transition-colors">Security</a></li>
                            <li><Link to="/support" className="hover:text-white transition-colors">Help Center</Link></li>
                        </ul>
                    </div>

                    <div>
                        <h4 className="text-white font-bold mb-6 tracking-wide">
                            <Link to="/tools" className="hover:text-[#facc15] transition-colors">
                                Tools
                            </Link>
                        </h4>
                        <ul className="space-y-3 text-sm text-slate-400">
                            <li>
                                <Link to="/tools/roi-calculator" className="hover:text-white transition-colors">
                                    ROI Calculator
                                </Link>
                            </li>
                            <li>
                                <Link to="/tools/timesheet-calculator" className="hover:text-white transition-colors">
                                    Timesheet &amp; Overtime
                                </Link>
                            </li>
                            <li>
                                <Link to="/tools/utilization-calculator" className="hover:text-white transition-colors">
                                    Utilization &amp; FTE
                                </Link>
                            </li>
                            <li className="pt-1">
                                <Link
                                    to="/tools"
                                    className="text-[#facc15] hover:underline font-medium transition-colors"
                                >
                                    View all tools &rarr;
                                </Link>
                            </li>
                        </ul>
                    </div>

                    <div>
                        <h4 className="text-white font-bold mb-6 tracking-wide">
                            <Link to="/blog" className="hover:text-[#facc15] transition-colors">
                                Blog
                            </Link>
                        </h4>
                        <ul className="space-y-3 text-sm text-slate-400">
                            {blogFooterLinks.map((post) => (
                                <li key={post.slug}>
                                    <Link
                                        to={`/blog/${post.slug}`}
                                        className="hover:text-white transition-colors"
                                    >
                                        {post.shortTitle}
                                    </Link>
                                </li>
                            ))}
                            <li className="pt-1">
                                <Link
                                    to="/blog"
                                    className="text-[#facc15] hover:underline font-medium transition-colors"
                                >
                                    View all articles &rarr;
                                </Link>
                            </li>
                        </ul>
                    </div>

                    <div>
                        <h4 className="text-white font-bold mb-6 tracking-wide">Company</h4>
                        <ul className="space-y-4 text-sm text-slate-400">
                            <li><a href="#" onClick={(e) => { e.preventDefault(); navigate('/about'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="hover:text-white transition-colors">About us</a></li>
                            <li>
                                {onContactClick ? (
                                    <button
                                        type="button"
                                        onClick={onContactClick}
                                        className="hover:text-white transition-colors cursor-pointer"
                                    >
                                        Contact
                                    </button>
                                ) : (
                                    <a href="mailto:contact@trackowl.io" className="hover:text-white transition-colors">Contact</a>
                                )}
                            </li>
                        </ul>
                    </div>

                    <div>
                        <h4 className="text-white font-bold mb-6 tracking-wide">Legal</h4>
                        <ul className="space-y-4 text-sm text-slate-400">
                            <li><a href="#" onClick={(e) => { e.preventDefault(); navigate('/privacy'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="hover:text-white transition-colors">Privacy policy</a></li>
                            <li><a href="#" onClick={(e) => { e.preventDefault(); navigate('/terms'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="hover:text-white transition-colors">Terms of service</a></li>
                            <li><a href="#" onClick={(e) => { e.preventDefault(); navigate('/security'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="hover:text-white transition-colors">Security</a></li>
                        </ul>
                    </div>

                    <div>
                        <h4 className="text-white font-bold mb-6 tracking-wide">Contact</h4>
                        <ul className="space-y-4 text-sm text-slate-400">
                            <li>
                                <a href="mailto:contact@trackowl.io" className="hover:text-[#facc15] font-medium transition-colors flex items-center gap-2">
                                    contact@trackowl.io
                                </a>
                            </li>
                        </ul>
                    </div>
                </div>

                <div className="pt-8 border-t border-white/10 flex flex-col md:flex-row justify-between items-center gap-4 text-xs font-medium text-slate-500">
                    <img src={HeaderLogo} className="h-6 object-contain opacity-50 hover:opacity-100 transition-opacity cursor-pointer" alt="TrackOwl" onClick={() => { navigate('/'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
                    <p>TrackOwl™ , a product by DigiReps®</p>
                </div>
            </div>
        </footer>
    );
}
