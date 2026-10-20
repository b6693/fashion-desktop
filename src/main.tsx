// Composition root: the ONLY place that chooses an implementation (docs/00-architecture.md §3.6).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { toAppError } from './shared/AppError';
import { createLocalServices } from './infrastructure/local/tauri/createLocalServices';
import { App } from './ui/App';
import { ServicesProvider } from './ui/ServicesProvider';
import { StartupError, StartupLoading } from './ui/pages/Startup';
import './ui/styles/app.css';

const container = document.getElementById('root');
if (container === null) throw new Error('#root element is missing from index.html');
const root = createRoot(container);

root.render(<StartupLoading />);

createLocalServices() // future: createRemoteServices(config) – not implemented
  .then((services) => {
    root.render(
      <StrictMode>
        <ServicesProvider services={services}>
          <App />
        </ServicesProvider>
      </StrictMode>,
    );
  })
  .catch((cause: unknown) => {
    root.render(<StartupError error={toAppError(cause)} />);
  });
