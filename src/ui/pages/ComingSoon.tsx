import { he } from '../i18n/he';

export const ComingSoonPage = ({ title }: { title: string }) => (
  <section>
    <h1>{title}</h1>
    <p className="muted">{he.comingSoon.message}</p>
  </section>
);
