import React from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { StoreProvider } from '../src/lib/store'
import { ServiceOrchestrationHub } from '../src/pages/clinical/ServiceOrchestrationHub'
import '../src/index.css'

// Test page: qa/service-orders-e2e.mjs puts the session and token in localStorage, against a real server.
if (import.meta.env.DEV) createRoot(document.getElementById('root')!).render(<React.StrictMode><MemoryRouter><StoreProvider><ServiceOrchestrationHub /></StoreProvider></MemoryRouter></React.StrictMode>)
