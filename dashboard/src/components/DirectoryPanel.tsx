import type { ReactNode } from 'react';
import type { PagedList } from '../hooks/usePagedList';
import { errorMessage } from '../lib/errors';
import { Notice } from './Notice';

export type ActiveFilter = 'ACTIVE' | 'INACTIVE' | 'ALL';
/** Variable `isActive` de la consulta: ausente cuando se piden todos. */
export const toIsActive = (value: ActiveFilter): { isActive?: boolean } =>
  value === 'ALL' ? {} : { isActive: value === 'ACTIVE' };

interface Props {
  list: PagedList<unknown>;
  filters: ReactNode;
  emptyText: string;
  onClearFilters: () => void;
  /** La tabla. */
  children: ReactNode;
}

/** Marco común de las listas de clientes y usuarios: filtros, estados vacíos, errores y paginación. */
export const DirectoryPanel = ({ list, filters, emptyText, onClearFilters, children }: Props) => (
  <section className="panel directory" aria-busy={list.loading}>
    <div className="filters filters-directory" role="search">{filters}</div>
    <p className="muted" role="status">{list.totalCount === 1 ? '1 resultado' : `${list.totalCount} resultados`}</p>
    {list.error && <Notice message={errorMessage(list.error)} onRetry={() => void list.revalidate().catch(() => undefined)} />}
    {list.items.length > 0 && <div className="table-scroll">{children}</div>}
    {list.items.length === 0 && !list.error && (
      <div className="empty">
        {list.loading ? <p>Cargando</p> : (
          <>
            <p>{emptyText}</p>
            <button type="button" className="button" onClick={onClearFilters}>Quitar filtros</button>
          </>
        )}
      </div>
    )}
    {list.hasMore && (
      <button type="button" className="button more" disabled={list.loadingMore} onClick={() => void list.loadMore().catch(() => undefined)}>
        {list.loadingMore ? 'Cargando' : `Cargar más (${list.items.length} de ${list.totalCount})`}
      </button>
    )}
  </section>
);

export const ActiveSelect = ({ value, onChange }: { value: ActiveFilter; onChange: (value: ActiveFilter) => void }) => (
  <label>
    <span>Estado</span>
    <select value={value} onChange={(e) => onChange(e.target.value as ActiveFilter)}>
      <option value="ACTIVE">Activos</option>
      <option value="INACTIVE">Inactivos</option>
      <option value="ALL">Todos</option>
    </select>
  </label>
);

export const ActiveTag = ({ isActive }: { isActive: boolean }) => (
  <span className={`status ${isActive ? 'status-completed' : 'status-cancelled'}`}>{isActive ? 'Activo' : 'Inactivo'}</span>
);
