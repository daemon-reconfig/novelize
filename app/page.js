'use client';
import dynamic from 'next/dynamic';

const App = dynamic(() => import('@/components/App'), {
  ssr: false,
  loading: () => <div style={{ minHeight: '100vh', background: '#151a2e' }} />,
});

export default function Page() {
  return <App />;
}
