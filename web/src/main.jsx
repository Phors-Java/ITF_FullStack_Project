
import { loadBranding } from './shared/theme/branding'
import { createRoot } from 'react-dom/client'

import 'bootstrap/dist/css/bootstrap.min.css'
import 'bootstrap/dist/js/bootstrap.bundle.min.js'
import './shared/theme/fonts.css'
import 'bootstrap-icons/font/bootstrap-icons.css'
import './shared/theme/layout.css'
import './App.css'

import App from './App.jsx'

document.documentElement.setAttribute(
  'data-bs-theme',
  localStorage.getItem('theme') || 'light'
)

loadBranding()

createRoot(document.getElementById('root')).render(<App />)
