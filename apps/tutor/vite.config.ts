import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
export default defineConfig({ base: '/app/', plugins: [react()], server: { port: 5174, strictPort: true, proxy: { '/api': 'http://localhost:4000' } } });
