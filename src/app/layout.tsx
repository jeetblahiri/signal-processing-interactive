import type { ReactNode } from 'react';
import './globals.css';
export const metadata = {
  icons: { icon: '/phaseform.svg' },
  title: 'Phaseform | Signal Studio',
  description:
    'An interactive signals and systems laboratory for building, transforming, and inspecting waveforms.',
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
