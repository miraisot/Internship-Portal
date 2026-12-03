import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 5175 so it can run next to Web-Evaluator (5173 / 5174).
export default defineConfig({
  plugins: [react()],
  server: { port: 5175 },
})
