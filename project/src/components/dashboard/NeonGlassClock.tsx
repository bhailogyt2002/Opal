import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';

interface Props {
  timeZone?: string;
  className?: string;
}

export default function NeonGlassClock({
  timeZone = 'Asia/Dubai',
  className = '',
}: Props) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const timeParts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).formatToParts(now);

  const getPart = (type: string) => timeParts.find((p) => p.type === type)?.value ?? '00';
  const hour = getPart('hour');
  const minute = getPart('minute');
  const second = getPart('second');
  const period = (getPart('dayPeriod') || '').toUpperCase();

  const dateLabel = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(now);

  return (
    <div className={`neon-theme-clock ${className}`}>
      <div className="neon-clock-glow-a" />
      <div className="neon-clock-glow-b" />

      <div className="relative flex items-center gap-1.5 text-[11px] font-medium tracking-wider uppercase neon-clock-date">
        <Clock className="h-3.5 w-3.5 neon-clock-icon" />
        <span>{dateLabel}</span>
      </div>

      <div className="relative mt-1.5 flex items-baseline gap-1 font-mono tabular-nums">
        <span className="text-2xl sm:text-3xl font-semibold tracking-tight neon-clock-time">
          {hour}:{minute}
        </span>
        <span className="text-sm font-semibold neon-clock-sec">
          :{second}
        </span>
        <span className="ml-1 rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider neon-clock-period">
          {period}
        </span>
      </div>
    </div>
  );
}