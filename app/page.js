'use client';
import dynamic from 'next/dynamic';

const App = dynamic(() => import('@/components/App'), {
  ssr: false,
  loading: () => <div style={{ minHeight: '100vh', background: '#000' }} />,
});

export default function Page() {
  return <App />;
}
