import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Saffron & Flame Kitchen — AI & Digital Food Ordering',
  description: 'Browse today’s menu, customize your meal, or order naturally with our AI Assistant.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
