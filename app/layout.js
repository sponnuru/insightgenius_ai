import './globals.css';

export const metadata = {
  title: 'InsightGenius · Today',
  description: 'Take your next step with your goals, photos and AI Pendant in one place.',
};

export const viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: "try{if(JSON.parse(localStorage.getItem('ig-theme'))==='dark')document.documentElement.dataset.theme='dark'}catch(e){}" }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
