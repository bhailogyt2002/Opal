import type { SocialLink } from '@/lib/socialLinks';
import SocialIcon from '@/components/ui/SocialIcon';

const TONES = {
  dark: 'bg-white/5 text-slate-400 hover:bg-amber-500 hover:text-white',
  light: 'bg-white/[0.06] text-slate-200 hover:bg-white/15 hover:text-white',
} as const;

export default function SocialLinkButtons({ links, variant }: { links: SocialLink[]; variant: keyof typeof TONES }) {
  if (links.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {links.map((link) => (
        <a
          key={link.platform}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={link.label}
          title={link.label}
          className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${TONES[variant]}`}
        >
          <SocialIcon platform={link.platform} size={18} />
        </a>
      ))}
    </div>
  );
}
