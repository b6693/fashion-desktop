import { RouterProvider, createHashRouter } from 'react-router-dom';
import { appRoutes } from './routes';

// Hash routing: the packaged app serves static files, so deep links must not depend on the server.
const router = createHashRouter(appRoutes);

export const App = () => <RouterProvider router={router} />;
