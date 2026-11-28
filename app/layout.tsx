import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'City Bingo — Toronto is your playground',
  description: 'Two teams. Thirty-one challenges. One very good day in Toronto.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
