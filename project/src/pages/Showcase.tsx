import { useEffect, useState } from 'react';
import {
  Menu, X, Phone, MessageCircle, ChevronLeft, ChevronRight,
  Building2, Layers, PanelTop, Building, Gem, Clock, Ruler, MapPin, Mail,
  Share2, ArrowRight, CheckCircle2, Award, Send, Loader2, Lock, Eye,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { loadSocialLinks, visibleSocialLinks, type SocialLink } from '@/lib/socialLinks';
import {
  loadShowcaseProjects, loadShowcaseLogo, loadHeroImageUrls, loadSiteSettings,
  SERVICES, WHY_CHOOSE_US, DEFAULT_SETTINGS, DEFAULT_HERO_IMAGES,
  type ShowcaseProject, type SiteSettings,
} from '@/lib/showcase';
import MediaPreview, { usePreviewUrls, type PreviewItem } from '@/components/ui/MediaPreview';
import SocialLinkButtons from '@/components/ui/SocialLinkButtons';
import LanguageSwitcher from '@/components/ui/LanguageSwitcher';

const iconMap: Record<string, typeof Building2> = {
  Building2, Layers, PanelTop, Building, Gem, Clock, Ruler,
};

// Apni selected photos ko public/images/ mein rakhein ya direct URLs replace karein:
const LOCAL_HERO_FALLBACKS = [
  '/images/hero-villa.jpg',       // pexels-luizavenanci-29334668.jpg
  '/images/heritage-cladding.jpg', // pexels-apyfz-34534745.jpg
  '/images/cornice-detail.jpg',    // pexels-xayriddin-38505321.jpg
];

const SERVICE_IMAGES: Record<string, string> = {
  'Natural Stone Installation': '/images/heritage-cladding.jpg',  // pexels-apyfz-34534745.jpg
  'Exterior Cladding': '/images/hero-villa.jpg',                  // pexels-luizavenanci-29334668.jpg
  'Interior Wall Panels': '/images/carved-facade.jpg',            // pexels-aboodi-18435543.jpg
  'Facades & Elevation Work': '/images/cornice-detail.jpg',       // pexels-xayriddin-38505321.jpg
};

const FALLBACK_PROJECT_IMG = '/images/classical-arch.jpg'; // pexels-aboodi-17365882.jpg

const CATEGORIES = ['All', 'Exterior', 'Interior', 'Commercial', 'Villa'] as const;
type Category = typeof CATEGORIES[number];

function shareUrl(url: string, title?: string) {
  const shareData: ShareData = { title: title || 'Aura Stone Project', text: title || 'Check out this project', url };
  if (navigator.share) navigator.share(shareData).catch(() => {});
  else if (navigator.clipboard) { navigator.clipboard.writeText(url); alert('Link copied!'); }
  else window.open(`https://wa.me/?text=${encodeURIComponent(url)}`, '_blank');
}

export default function Showcase({ onPortalLogin }: { onPortalLogin: () => void }) {
  const [projects, setProjects] = useState<ShowcaseProject[]>([]);
  const [logoUrl, setLogoUrl] = useState('/assets/Mono_White_BG.jpeg');
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SETTINGS);
  const [heroImages, setHeroImages] = useState<string[]>(DEFAULT_HERO_IMAGES);
  const [socialLinks, setSocialLinks] = useState<SocialLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroIdx, setHeroIdx] = useState(0);
  const [category, setCategory] = useState<Category>('All');
  const { previewItems, previewIndex, setPreviewIndex, previewOpen, openPreview, closePreview } = usePreviewUrls();

  // Quote form
  const [quote, setQuote] = useState({ name: '', phone: '', email: '', service: '', message: '' });
  const [quoteSending, setQuoteSending] = useState(false);
  const [quoteSent, setQuoteSent] = useState(false);

  useEffect(() => {
    loadShowcaseProjects().then(setProjects).finally(() => setLoading(false));
    loadShowcaseLogo().then(setLogoUrl);
    loadSiteSettings(true).then(setSettings);
    loadHeroImageUrls().then((urls) => {
      if (urls && urls.length > 0) setHeroImages(urls);
      else setHeroImages(LOCAL_HERO_FALLBACKS);
    });
    loadSocialLinks().then(setSocialLinks).catch(() => setSocialLinks([]));
  }, []);

  // Hero carousel auto-advance
  useEffect(() => {
    if (heroImages.length <= 1) return;
    const t = setInterval(() => setHeroIdx((i) => (i + 1) % heroImages.length), 6000);
    return () => clearInterval(t);
  }, [heroImages.length]);

  // Smooth reveal on scroll
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('.reveal'));
    if (nodes.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -60px 0px' },
    );
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [loading]);

  const filteredProjects = category === 'All' ? projects : projects.filter((p) => p.category === category);

  const openProjectGallery = (p: ShowcaseProject) => {
    const urls = p.photoUrls.length > 0 ? p.photoUrls : (p.thumbnailUrl ? [p.thumbnailUrl] : [FALLBACK_PROJECT_IMG]);
    const items: PreviewItem[] = urls.map((u) => ({ url: u, type: 'image' as const }));
    openPreview(items, 0);
  };

  const sendQuote = async () => {
    if (!quote.name.trim() || !quote.phone.trim()) return;
    setQuoteSending(true);
    const { data } = await supabase.from('quote_requests').insert({
      name: quote.name, phone: quote.phone, email: quote.email,
      service: quote.service, message: quote.message,
    }).select();
    setQuoteSending(false);
    if (data) { setQuoteSent(true); setQuote({ name: '', phone: '', email: '', service: '', message: '' }); }
  };

  const navLinks = [
    { label: 'Services', href: '#services' },
    { label: 'Projects', href: '#projects' },
    { label: 'Why Us', href: '#why-us' },
    { label: 'Contact', href: '#contact' },
  ];

  const scrollTo = (href: string) => {
    setMobileMenuOpen(false);
    document.querySelector(href)?.scrollIntoView({ behavior: 'smooth' });
  };

  const headlineWords = settings.hero_headline.trim().split(' ');
  const headlineLead = headlineWords.slice(0, -2).join(' ') || settings.hero_headline;
  const headlineAccent = headlineWords.length > 2 ? headlineWords.slice(-2).join(' ') : '';

  return (
    <div className="min-h-screen bg-[#F6F5F2] text-[#111315] selection:bg-amber-200 selection:text-[#111315]">
      {/* ===== Desktop + Mobile Nav ===== */}
      <header className="fixed top-0 left-0 right-0 z-40 bg-gradient-to-b from-black/75 via-black/45 to-transparent backdrop-blur-[4px] safe-top-bar-fixed">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between h-16 lg:h-20">
          <div className="flex items-center gap-3">
            <img src={logoUrl} alt="Aura Stone logo" className="w-9 h-9 rounded-lg object-cover ring-1 ring-white/25" />
            <div className="hidden sm:block">
              <h1 className="font-semibold text-white tracking-[0.14em] text-sm leading-none">AURASTONE</h1>
              <p className="text-[10px] text-white/70 tracking-[0.22em] uppercase mt-1">Contracting</p>
            </div>
          </div>

          <nav className="hidden lg:flex items-center gap-9">
            {navLinks.map((l) => (
              <button
                key={l.href}
                onClick={() => scrollTo(l.href)}
                className="text-sm font-medium text-white/85 hover:text-amber-300 transition-colors"
              >
                {l.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden md:block">
              <LanguageSwitcher variant="light" />
            </div>
            <button
              type="button"
              onClick={onPortalLogin}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 hover:bg-amber-300 text-[#111315] text-xs font-semibold px-3.5 py-2 transition-colors shadow-sm"
            >
              <Lock size={13} />
              <span className="lg:hidden">Login</span>
              <span className="hidden lg:inline">Staff Login</span>
            </button>
            <button
              type="button"
              onClick={() => scrollTo('#contact')}
              className="hidden sm:inline-flex items-center px-5 py-2.5 rounded-full bg-[#F6F5F2] text-[#111315] text-sm font-medium hover:bg-white transition-colors"
            >
              Get a Quote
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-full bg-black/35 text-white hover:bg-black/55 transition-colors"
              aria-label="Open menu"
            >
              <Menu size={22} />
            </button>
          </div>
        </div>
      </header>

      {/* ===== Mobile Slide-out Drawer (High Contrast) ===== */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)} />
          <div className="absolute right-0 top-0 h-full w-72 bg-[#111315] text-[#F6F5F2] border-l border-white/10 
shadow-2xl flex flex-col safe-top-inset">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <img src={logoUrl} alt="Logo" className="w-8 h-8 rounded-lg object-cover ring-1 ring-white/15" />
                <span className="font-semibold tracking-[0.14em] text-white text-sm">AURASTONE</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Close menu"
              >
                <X size={20} />
              </button>
            </div>
            <nav className="flex-1 px-5 py-6 space-y-1">
              {navLinks.map((l) => (
                <button
                  key={l.href}
                  type="button"
                  onClick={() => scrollTo(l.href)}
                  className="w-full text-left px-4 py-3 rounded-xl text-white font-medium hover:bg-white/10 transition-colors flex items-center justify-between"
                >
                  {l.label} <ArrowRight size={16} className="text-amber-300" />
                </button>
              ))}
            </nav>
            <div className="px-5 py-5 border-t border-white/10 space-y-2.5">
              <div className="pb-1">
                <LanguageSwitcher variant="light" />
              </div>
              <div className="pb-1">
                <SocialLinkButtons links={visibleSocialLinks(socialLinks)} variant="dark" />
              </div>
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); scrollTo('#contact'); }}
                className="w-full py-3 rounded-full bg-[#F6F5F2] text-[#111315] text-sm font-semibold hover:bg-white transition-colors"
              >
                Get a Quote
              </button>
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); onPortalLogin(); }}
                className="w-full py-3 rounded-full bg-amber-400 text-[#111315] text-sm font-semibold hover:bg-amber-300 transition-colors flex items-center justify-center gap-2"
              >
                <Lock size={14} /> Staff / Portal Login
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Editorial Full-Bleed Hero ===== */}
      <section className="relative h-[92vh] min-h-[620px] overflow-hidden group bg-[#1C1D1F]">
        {heroImages.map((img, i) => (
          <div
            key={i}
            className={`absolute inset-0 transition-opacity duration-1000 ${i === heroIdx ? 'opacity-100' : 'opacity-0'}`}
          >
            <img
              src={img}
              alt="AuraStone architectural cladding"
              className={`w-full h-full object-cover transition-transform duration-[6000ms] ease-out ${
                i === heroIdx ? 'scale-105' : 'scale-100'
              }`}
            />
          </div>
        ))}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-black/25" />

        {heroImages.length > 1 && (
          <>
            <button
              onClick={() => setHeroIdx((i) => (i - 1 + heroImages.length) % heroImages.length)}
              className="absolute left-5 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-white/15 backdrop-blur-md text-white hover:bg-white/25 opacity-0 group-hover:opacity-100 transition-opacity"
              title="Previous"
            >
              <ChevronLeft size={22} />
            </button>
            <button
              onClick={() => setHeroIdx((i) => (i + 1) % heroImages.length)}
              className="absolute right-5 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-white/15 backdrop-blur-md text-white hover:bg-white/25 opacity-0 group-hover:opacity-100 transition-opacity"
              title="Next"
            >
              <ChevronRight size={22} />
            </button>
          </>
        )}

        <div className="relative z-10 h-full max-w-7xl mx-auto px-4 sm:px-6 flex flex-col justify-end pb-16 sm:pb-24 pt-24">
          <div className="max-w-3xl">
            <p className="text-xs font-medium tracking-[0.24em] uppercase text-amber-300/95 mb-4">
              UAE Architectural Stone Specialists
            </p>
            <h1 className="text-4xl sm:text-6xl lg:text-7xl font-light text-white leading-[1.06] tracking-tight">
              {headlineLead}{' '}
              {headlineAccent && <span className="font-serif italic text-amber-200">{headlineAccent}</span>}
            </h1>
            <p className="mt-5 text-base sm:text-lg text-white/85 max-w-xl leading-relaxed font-light">
              {settings.hero_subheadline}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                onClick={() => scrollTo('#projects')}
                className="px-7 py-3.5 rounded-full bg-[#F6F5F2] text-[#111315] text-sm font-medium hover:bg-white transition-colors"
              >
                Explore Portfolio
              </button>
              <button
                onClick={() => scrollTo('#contact')}
                className="px-7 py-3.5 rounded-full border border-white/40 bg-black/20 backdrop-blur-sm text-white text-sm font-medium hover:bg-white/15 transition-colors"
              >
                Request a Quote
              </button>
            </div>
          </div>
        </div>

        {/* Indicators */}
        <div className="absolute bottom-7 right-6 z-20 flex gap-2">
          {heroImages.map((_, i) => (
            <button
              key={i}
              onClick={() => setHeroIdx(i)}
              className={`h-1.5 rounded-full transition-all ${i === heroIdx ? 'w-8 bg-amber-300' : 'w-2 bg-white/45 hover:bg-white/75'}`}
              aria-label={`Slide ${i + 1}`}
            />
          ))}
        </div>
      </section>

      {/* ===== Editorial Story + Stats Strip ===== */}
      <section className="py-16 sm:py-24 border-b border-black/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-3xl mb-14 reveal">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-700 mb-4">Our Craft</p>
            <p className="text-2xl sm:text-3xl lg:text-4xl font-light leading-snug text-[#111315]">
              We craft timeless stone facades and interior finishes that{' '}
              <span className="font-serif italic text-amber-800">endure the Emirates climate</span> — from private villas to landmark heritage structures.
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-black/10 pt-10 gap-8 reveal">
            {[
              { value: '15+', label: 'Years in the UAE' },
              { value: '200+', label: 'Completed Projects' },
              { value: '50+', label: 'Stone Varieties' },
              { value: '100%', label: 'Client Satisfaction' },
            ].map((s) => (
              <div key={s.label} className="lg:border-r lg:last:border-r-0 border-black/10 lg:pr-6">
                <p className="text-4xl lg:text-5xl font-light tracking-tight text-[#111315]">{s.value}</p>
                <p className="text-xs text-neutral-500 mt-2 uppercase tracking-[0.16em]">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===== Services ===== */}
      <section id="services" className="py-20 lg:py-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14 reveal">
            <div>
              <p className="text-xs font-semibold text-amber-700 uppercase tracking-[0.22em] mb-3">Our Expertise</p>
              <h2 className="text-3xl lg:text-4xl font-light tracking-tight text-[#111315]">Stone Cladding Services</h2>
            </div>
            <p className="text-neutral-600 max-w-md text-sm leading-relaxed">
              Precision supply and installation for luxury villas, commercial elevations, and classical architectural detailing.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 reveal">
            {SERVICES.map((s) => {
              const Icon = iconMap[s.icon] || Building2;
              return (
                <div key={s.title} className="group flex flex-col">
                  <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-neutral-200 mb-5">
                    <img
                      src={SERVICE_IMAGES[s.title] || FALLBACK_PROJECT_IMG}
                      alt={s.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                    />
                    <div className="absolute top-3 left-3 w-9 h-9 rounded-full bg-[#F6F5F2]/90 backdrop-blur-sm flex items-center justify-center">
                      <Icon size={16} className="text-amber-700" />
                    </div>
                  </div>
                  <h3 className="font-medium text-[#111315] text-lg">{s.title}</h3>
                  <p className="text-sm text-neutral-600 mt-1.5 leading-relaxed">{s.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===== Featured Projects ===== */}
      <section id="projects" className="py-20 lg:py-28 bg-white border-y border-black/8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 reveal">
            <div>
              <p className="text-xs font-semibold text-amber-700 uppercase tracking-[0.22em] mb-3">Portfolio</p>
              <h2 className="text-3xl lg:text-4xl font-light tracking-tight text-[#111315]">Selected Projects</h2>
            </div>

            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  onClick={() => setCategory(c)}
                  className={`px-4 py-1.5 rounded-full text-xs font-medium tracking-wide transition-all ${
                    category === c
                      ? 'bg-[#111315] text-[#F6F5F2]'
                      : 'bg-transparent text-neutral-600 border border-black/15 hover:border-black/40 hover:text-[#111315]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center py-20">
              <div className="w-8 h-8 border-2 border-amber-700 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : filteredProjects.length === 0 ? (
            <div className="text-center py-16 border border-dashed border-black/15 rounded-2xl">
              <Building2 size={36} className="text-neutral-400 mx-auto mb-3" />
              <p className="text-neutral-500 text-sm">No projects in this category yet. Check back soon.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 reveal">
              {filteredProjects.map((p) => (
                <div key={p.id} className="group cursor-pointer" onClick={() => openProjectGallery(p)}>
                  <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-neutral-100">
                    <img
                      src={p.thumbnailUrl || FALLBACK_PROJECT_IMG}
                      alt={p.name || 'AuraStone project'}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                      onContextMenu={(e) => e.preventDefault()}
                      draggable={false}
                    />
                    <span className="absolute top-3 left-3 px-3 py-1 rounded-full text-[11px] font-medium bg-[#F6F5F2]/90 
                    text-[#111315] backdrop-blur-sm">
                      {p.category}
                    </span>
                    <div className="absolute inset-0 flex items-center justify-center gap-2.5 opacity-0 group-
hover:opacity-100 transition-opacity bg-black/30">
                      <button
                        onClick={(e) => { e.stopPropagation(); openProjectGallery(p); }}
                        className="px-4 py-2 rounded-full bg-[#F6F5F2] text-[#111315] text-xs font-medium flex items-center gap-1.5 hover:bg-white transition-colors"
                      >
                        <Eye size={14} /> View
                      </button>
                      {p.thumbnailUrl && (
                        <button
                          onClick={(e) => { e.stopPropagation(); shareUrl(p.thumbnailUrl!, p.name); }}
                          className="px-4 py-2 rounded-full bg-amber-600 text-white text-xs font-medium flex items-center gap-1.5 hover:bg-amber-700 transition-colors"
                        >
                          <Share2 size={14} /> Share
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="pt-3 flex items-baseline justify-between gap-3">
                    <h3 className="font-medium text-[#111315] text-base truncate">{p.name || 'Architectural Stone Project'}</h3>
                    <span className="text-xs text-neutral-500 whitespace-nowrap">{p.category}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ===== Why Choose Us ===== */}
      <section id="why-us" className="py-20 lg:py-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center reveal">
            <div>
              <p className="text-xs font-semibold text-amber-700 uppercase tracking-[0.22em] mb-3">Why AuraStone</p>
              <h2 className="text-3xl lg:text-4xl font-light tracking-tight text-[#111315] mb-5">
                Built on quality, <span className="font-serif italic">delivered with precision.</span>
              </h2>
              <p className="text-neutral-600 leading-relaxed mb-8 text-sm sm:text-base">
                We combine traditional stonemasonry with modern mechanical fixing systems to deliver facades that stay flawless for decades.
              </p>
              <div className="space-y-6">
                {WHY_CHOOSE_US.map((w) => {
                  const Icon = iconMap[w.icon] || Gem;
                  return (
                    <div key={w.title} className="flex gap-4 pb-5 border-b border-black/8 last:border-b-0">
                      <div className="flex-shrink-0 w-10 h-10 rounded-full bg-amber-500/10 flex items-center justify-center">
                        <Icon size={18} className="text-amber-700" />
                      </div>
                      <div>
                        <h3 className="font-medium text-[#111315]">{w.title}</h3>
                        <p className="text-sm text-neutral-600 mt-1 leading-relaxed">{w.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="relative">
              <div className="grid grid-cols-2 gap-4">
                <img
                  src="/images/carved-facade.jpg"
                  alt="Detailed carved stone facade"
                  className="rounded-2xl h-72 sm:h-80 w-full object-cover"
                />
                <img
                  src="/images/mosque-heritage.jpg"
                  alt="Heritage stone minaret"
                  className="rounded-2xl h-72 sm:h-80 w-full object-cover mt-10"
                />
              </div>
              <div className="absolute -bottom-5 left-6 hidden sm:flex items-center gap-3 rounded-2xl bg-[#111315] text-[#F6F5F2] px-5 py-4 shadow-xl">
                <Award size={22} className="text-amber-400" />
                <div>
                  <p className="font-medium text-sm leading-none">Trusted Partner</p>
                  <p className="text-neutral-400 text-[11px] mt-1">Across Dubai & Abu Dhabi</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===== Contact / Quote ===== */}
      <section id="contact" className="py-20 lg:py-28 bg-[#111315] text-[#F6F5F2]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 reveal">
            <div>
              <p className="text-xs font-semibold text-amber-400 uppercase tracking-[0.22em] mb-3">Get In Touch</p>
              <h2 className="text-3xl lg:text-4xl font-light tracking-tight text-white mb-4">
                Request a <span className="font-serif italic text-amber-200">free consultation.</span>
              </h2>
              <p className="text-neutral-400 leading-relaxed mb-8 text-sm sm:text-base">
                Share your drawings or site details and our team will respond within 24 hours with a tailored estimate.
              </p>

              <div className="space-y-4">
                <a href={`tel:${settings.phone.replace(/\s/g, '')}`} className="flex items-center gap-4 group">
                  <div className="w-10 h-10 rounded-full border border-white/15 flex items-center justify-center group-hover:bg-amber-500 group-hover:border-amber-500 transition-colors">
                    <Phone size={16} className="text-white" />
                  </div>
                  <div>
                    <p className="text-[11px] text-neutral-400 uppercase tracking-wider">Call Us</p>
                    <p className="text-white font-medium text-sm">{settings.phone}</p>
                  </div>
                </a>
                <a href={`https://wa.me/${settings.whatsapp}`} target="_blank" rel="noreferrer" className="flex items-center gap-4 group">
                  <div className="w-10 h-10 rounded-full border border-white/15 flex items-center justify-center group-hover:bg-emerald-500 group-hover:border-emerald-500 transition-colors">
                    <MessageCircle size={16} className="text-white" />
                  </div>
                  <div>
                    <p className="text-[11px] text-neutral-400 uppercase tracking-wider">WhatsApp</p>
                    <p className="text-white font-medium text-sm">Chat with us instantly</p>
                  </div>
                </a>
                <a href={`mailto:${settings.email}`} className="flex items-center gap-4 group">
                  <div className="w-10 h-10 rounded-full border border-white/15 flex items-center justify-center group-hover:bg-amber-500 group-hover:border-amber-500 transition-colors">
                    <Mail size={16} className="text-white" />
                  </div>
                  <div>
                    <p className="text-[11px] text-neutral-400 uppercase tracking-wider">Email</p>
                    <p className="text-white font-medium text-sm">{settings.email}</p>
                  </div>
                </a>
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full border border-white/15 flex items-center justify-center">
                    <MapPin size={16} className="text-white" />
                  </div>
                  <div>
                    <p className="text-[11px] text-neutral-400 uppercase tracking-wider">Address</p>
                    <p className="text-white font-medium text-sm">{settings.address}</p>
                  </div>
                </div>
              </div>

              <div className="mt-8 rounded-2xl overflow-hidden border border-white/10">
                <iframe
                  title="Location Map"
                  src={`https://www.google.com/maps?q=${encodeURIComponent(settings.map_query)}&output=embed`}
                  className="w-full h-52 grayscale contrast-125 opacity-90"
                  loading="lazy"
                />
              </div>
            </div>

            <div className="rounded-3xl bg-[#F6F5F2] text-[#111315] p-7 sm:p-10 shadow-2xl">
              {quoteSent ? (
                <div className="flex flex-col items-center justify-center h-full text-center py-12">
                  <div className="w-14 h-14 rounded-full bg-emerald-500/15 flex items-center justify-center mb-4">
                    <CheckCircle2 size={28} className="text-emerald-600" />
                  </div>
                  <h3 className="text-xl font-medium text-[#111315]">Quote Request Sent</h3>
                  <p className="text-neutral-600 mt-2 max-w-sm text-sm">Thank you for reaching out. Our team will contact you within 24 hours.</p>
                  <button
                    onClick={() => setQuoteSent(false)}
                    className="mt-6 text-sm font-medium text-amber-700 hover:text-amber-800 transition-colors"
                  >
                    Send another request
                  </button>
                </div>
              ) : (
                <>
                  <h3 className="text-xl font-medium text-[#111315] mb-1">Send Us a Message</h3>
                  <p className="text-sm text-neutral-500 mb-6">Fill in your details and we'll get back to you promptly.</p>
                  <div className="space-y-4">
                    <div>
                      <label className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Full Name *</label>
                      <input
                        value={quote.name}
                        onChange={(e) => setQuote({ ...quote, name: e.target.value })}
                        className="mt-1.5 w-full rounded-xl border border-black/15 bg-white px-4 py-2.5 text-sm 
                      focus:outline-none focus:border-amber-600"
                        placeholder="Your name"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Phone *</label>
                        <input
                          value={quote.phone}
                          onChange={(e) => setQuote({ ...quote, phone: e.target.value })}
                          className="mt-1.5 w-full rounded-xl border border-black/15 bg-white px-4 py-2.5 text-sm focus:outline-none focus:border-amber-600"
                          placeholder="+971 50 ..."
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Email</label>
                        <input
                          value={quote.email}
                          onChange={(e) => setQuote({ ...quote, email: e.target.value })}
                          className="mt-1.5 w-full rounded-xl border border-black/15 bg-white px-4 py-2.5 text-sm focus:outline-none focus:border-amber-600"
                          placeholder="you@email.com"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Service Required</label>
                      <select
                        value={quote.service}
                        onChange={(e) => setQuote({ ...quote, service: e.target.value })}
                        className="mt-1.5 w-full rounded-xl border border-black/15 bg-white px-4 py-2.5 text-sm focus:outline-none focus:border-amber-600"
                      >
                        <option value="">Select a service</option>
                        {SERVICES.map((s) => (
                          <option key={s.title} value={s.title}>{s.title}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Project Details</label>
                      <textarea
                        rows={4}
                        value={quote.message}
                        onChange={(e) => setQuote({ ...quote, message: e.target.value })}
                        className="mt-1.5 w-full rounded-xl border border-black/15 bg-white px-4 py-2.5 text-sm focus:outline-none focus:border-amber-600"
                        placeholder="Location, approximate area, stone preference..."
                      />
                    </div>
                    <button
                      type="button"
                      onClick={sendQuote}
                      disabled={quoteSending}
                      className="w-full py-3.5 rounded-full bg-[#111315] text-[#F6F5F2] text-sm font-medium hover:bg-neutral-800 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
                    >
                      {quoteSending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                      {quoteSending ? 'Sending...' : 'Send Quote Request'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}                    