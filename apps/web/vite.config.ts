import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  preview: {
    allowedHosts: [
      'galopweb-production-39fa.up.railway.app',
    ],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@galop/shared': path.resolve(__dirname, '../../packages/shared/src'),
      '@galop/supabase-client': path.resolve(__dirname, '../../packages/supabase-client/src'),
    },
  },
  // Optimize deps from monorepo packages
  optimizeDeps: {
    include: ['@galop/shared', '@galop/supabase-client'],
  },
})
