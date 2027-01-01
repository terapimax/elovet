import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { queryClient, Toasts } from '@elovet/ui';
import '@elovet/ui/base.css';
import './app.css';
import { App } from './App.tsx';

createRoot(document.getElementById('root')!).render(<QueryClientProvider client={queryClient}><BrowserRouter><App /></BrowserRouter><Toasts /></QueryClientProvider>);
