import { createRoot } from 'react-dom/client'
import '@fontsource-variable/red-hat-display'
import '@fontsource-variable/red-hat-text'
import './style.css'
import { App } from './app'
createRoot(document.getElementById('root')!).render(<App />)
