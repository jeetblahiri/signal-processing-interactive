import React from 'react';
import { createRoot } from 'react-dom/client';
import Studio from '../src/components/studio/Studio';
import '../src/app/globals.css';
createRoot(document.getElementById('app')!).render(
  <React.StrictMode>
    <Studio />
  </React.StrictMode>,
);
