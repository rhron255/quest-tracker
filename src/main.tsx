import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/600.css';
import './styles/quest.css';
import './styles/app.css';
import { App } from './App';
import { createBackend } from './backend';
import { StoreProvider } from './data/store';

createBackend().then((backend) => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <StoreProvider backend={backend}>
        <App />
      </StoreProvider>
    </StrictMode>,
  );
});
