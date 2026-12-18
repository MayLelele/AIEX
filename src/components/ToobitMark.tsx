/// <reference types="vite/client" />
import { cn } from '@/shared/lib/cn';

export function ToobitMark({ className, variant = 'mark' }: { className: string; variant?: 'mark' | 'wordmark' }) {
  const base = import.meta.env.BASE_URL + 'brand/' + variant;
  const alt = variant === 'wordmark' ? 'Toobit' : '';
  const imageClass = 'h-full w-full object-contain';
  return (
    <span className={cn('inline-block shrink-0', className)}>
      <img src={base + '.svg'} alt={alt} draggable={false} className={cn(imageClass, 'dark:hidden')} />
      <img src={base + '-dark.svg'} alt={alt} draggable={false} className={cn(imageClass, 'hidden dark:block')} />
    </span>
  );
}
