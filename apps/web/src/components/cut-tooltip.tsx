import { useLayoutEffect, useRef, useState } from 'react';
import './cut-tooltip.css';
import type { CutTooltipProps } from './cut-tooltip.types';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

/** When a `data-cut` text inside is cut, this takes focus (the grid's arrow keys reach it, not Tab) and hover or focus shows `content`. */
export function CutTooltip({
  content,
  className,
  tabbable = true,
  children,
}: CutTooltipProps) {
  const box = useRef<HTMLDivElement>(null);
  const [cut, setCut] = useState(false);
  // No dependencies: new data can change what is cut without resizing the box.
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () =>
      setCut(
        [...element.querySelectorAll('[data-cut]')].some(
          (text) => text.scrollHeight > text.clientHeight,
        ),
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  });
  return (
    <Tooltip disabled={!cut}>
      <TooltipTrigger
        render={<div ref={box} tabIndex={cut && tabbable ? 0 : undefined} />}
        className={className}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent className="grid gap-1">{content}</TooltipContent>
    </Tooltip>
  );
}
