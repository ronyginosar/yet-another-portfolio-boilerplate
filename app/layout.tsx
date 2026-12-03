import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './reset.css';

/**
 * Site-wide <head> metadata. Pages can override any field by exporting their
 * own `metadata`. The favicon is picked up automatically from app/favicon.ico.
 */
export const metadata: Metadata = {
  title: process.env.NEXT_PUBLIC_TITLE,
  description: process.env.NEXT_PUBLIC_DESCRIPTION,
};

/** Root layout: the HTML shell shared by every page. */
const RootLayout = ({ children }: { children: ReactNode }) => (
  <html lang="en">
    <body>{children}</body>
  </html>
);

export default RootLayout;
