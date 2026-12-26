import { useState } from 'react';

interface AppIconProps {
  src: string | null | undefined;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AppIconProps['size']>, string> = {
  xs: 'w-6 h-6 rounded-md text-[10px]',
  sm: 'w-9 h-9 rounded-lg text-xs',
  md: 'w-11 h-11 rounded-xl text-sm',
  lg: 'w-16 h-16 rounded-2xl text-lg',
};

export function AppIcon({ src, name, size = 'md', className = '' }: AppIconProps) {
  const [failed, setFailed] = useState(false);
  const initials = (name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  if (!src || failed) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} ${className} shrink-0 flex items-center justify-center bg-indigo-50 text-indigo-600 font-bold border border-indigo-100 select-none`}
        title={name}
      >
        {initials || '?'}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${SIZE_CLASSES[size]} ${className} shrink-0 object-cover bg-slate-100 border border-slate-200/80 shadow-2xs`}
    />
  );
}
