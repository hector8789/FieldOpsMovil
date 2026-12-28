import type { ReactNode } from 'react';
import type { ViewerFieldsFragment } from '../graphql/generated/graphql';
import { SECTIONS, type Section } from '../hooks/useSection';
import { initials } from '../lib/format';
import { LiveBadge } from './LiveBadge';

interface Props {
  viewer: ViewerFieldsFragment;
  section: Section;
  onSignOut: () => void;
  children: ReactNode;
}

export const Shell = ({ viewer, section, onSignOut, children }: Props) => (
  <div className="app">
    <header className="topbar">
      <p className="brand">FieldOps</p>
      <span className="org">{viewer.organization.name}</span>
      <nav aria-label="Secciones">
        {SECTIONS.map(({ id, label }) => (
          <a key={id} href={`#/${id}`} aria-current={id === section ? 'page' : undefined}>{label}</a>
        ))}
      </nav>
      {/* Solo las órdenes escuchan cambios en vivo. */}
      {section === 'ordenes' && <LiveBadge />}
      <span className="viewer">
        <span className="avatar" aria-hidden="true">{initials(viewer.fullName)}</span>
        <span className="viewer-name">{viewer.fullName}</span>
      </span>
      <button type="button" className="button button-quiet" onClick={onSignOut}>Salir</button>
    </header>
    {children}
  </div>
);
