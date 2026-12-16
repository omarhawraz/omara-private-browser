import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initOmaraTapMotion } from './utils/tapRipple';

initOmaraTapMotion();

createRoot(document.getElementById('root')!).render(<App />);
