import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({plugins:[react()],server:{host:'127.0.0.1',port:43671,strictPort:true},define:{'import.meta.env.VITE_API_URL':'""','import.meta.env.VITE_STATIC_BODY_PREVIEW':'true'}})
