import { createContext, useContext, type ReactNode } from 'react';
import type { AppServices } from '../application/AppServices';
import type { UseCases } from '../application/UseCases';
import type { RuntimeCapabilities } from '../ports/RuntimeCapabilities';

// The UI reaches services only through these hooks (.claude/rules/frontend.md).
// The composition root decides which implementation is provided.

const ServicesContext = createContext<AppServices | null>(null);

export const ServicesProvider = ({ services, children }: { services: AppServices; children: ReactNode }) => (
  <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>
);

const useServices = (): AppServices => {
  const services = useContext(ServicesContext);
  if (services === null) throw new Error('ServicesProvider is missing');
  return services;
};

export const useUseCases = (): UseCases => useServices().useCases;

export const useCapabilities = (): RuntimeCapabilities => useServices().capabilities;
