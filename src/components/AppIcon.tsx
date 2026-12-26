import { useEffect, useRef, useState } from 'react';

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
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setFailed(false);
    const img = imgRef.current;
    if (src && img && img.complete && img.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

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
    <div
      className={`${SIZE_CLASSES[size]} ${className} relative shrink-0 overflow-hidden bg-slate-100 border border-slate-200/80 shadow-2xs`}
    >
      {!loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-slate-200/80 animate-pulse"
        />
      )}
      <img
        ref={imgRef}
        src={src}
        alt={name}
        loading="lazy"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover transition-opacity duration-200 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}
