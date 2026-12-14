import { createRoot } from 'react-dom/client'
import 'bootstrap/dist/css/bootstrap.min.css'
import App from './App.jsx'

document.documentElement.setAttribute('data-bs-theme', localStorage.getItem('theme') || 'light')

createRoot(document.getElementById('root')).render(<App />)