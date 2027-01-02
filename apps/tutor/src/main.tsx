import './install.tsx';
import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { isNative, DemoBar, queryClient, Toasts } from '@elovet/ui';
import '@elovet/ui/base.css';
import './app.css';
import { App } from './App.tsx';
import { Device } from './device.tsx';

createRoot(document.getElementById('root')!).render(<QueryClientProvider client={queryClient}><BrowserRouter basename="/app"><DemoBar at="tutor" /><Device><App /><Toasts /></Device></BrowserRouter></QueryClientProvider>);
if (import.meta.env.PROD && !isNative && 'serviceWorker' in navigator) navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).catch(() => {});
