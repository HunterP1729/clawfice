import type { SVGProps } from 'react';
import { MARK, WORDMARK } from './logo.ts';

/** Clawfice symbol. The claw takes the text color, the window is always brand green. */
export function LogoMark({ size = 22, ...rest }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false" {...rest}>
      <path d={MARK.claw} fill="currentColor" />
      <path d={MARK.window} fill="#77DD77" />
    </svg>
  );
}

/** CLAWFICE in block letters. Decorative: pair it with real text or a label. */
export function Wordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox={`0 0 ${WORDMARK.width} ${WORDMARK.height}`} fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      <path d={WORDMARK.path} fillRule="evenodd" />
    </svg>
  );
}
