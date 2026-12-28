import { useMemo, useState } from 'react';
import { CustomerDialog } from '../components/CustomerDialog';
import { ActiveSelect, ActiveTag, DirectoryPanel, toIsActive, type ActiveFilter } from '../components/DirectoryPanel';
import { Icon } from '../components/Icon';
import type { CustomerFieldsFragment, CustomersQueryVariables } from '../graphql/generated/graphql';
import { CUSTOMERS } from '../graphql/operations';
import { useDebounced } from '../hooks/useDebounced';
import { PAGE_SIZE, usePagedList } from '../hooks/usePagedList';

const INITIAL = { search: '', active: 'ACTIVE' as ActiveFilter };

export const CustomersScreen = () => {
  const [filter, setFilter] = useState(INITIAL);
  /** Cliente en edición, 'new' para un alta o null si no hay diálogo. */
  const [editing, setEditing] = useState<CustomerFieldsFragment | 'new' | null>(null);
  const [message, setMessage] = useState('');
  const search = useDebounced(filter.search, 300).trim();
  const variables = useMemo((): CustomersQueryVariables => ({
    first: PAGE_SIZE, ...toIsActive(filter.active), ...(search.length >= 2 && { search }),
  }), [filter.active, search]);
  const list = usePagedList(CUSTOMERS, variables, (data) => data.customers);

  const saved = (name: string): void => {
    setMessage(editing === 'new' ? `Se creó el cliente ${name}.` : `Se guardaron los cambios de ${name}.`);
    setEditing(null);
    void list.revalidate().catch(() => undefined);
  };
  const open = (target: CustomerFieldsFragment | 'new'): void => { setMessage(''); setEditing(target); };

  return (
    <main>
      <div className="page-head">
        <h1>Clientes</h1>
        <button type="button" className="button button-primary" onClick={() => open('new')}>
          <Icon name="plus" />
          Nuevo cliente
        </button>
      </div>
      <p className="saved" role="status">{message}</p>
      <DirectoryPanel
        list={list}
        emptyText="Ningún cliente coincide con estos filtros."
        onClearFilters={() => setFilter({ ...INITIAL, active: 'ALL' })}
        filters={(
          <>
            <label className="filter-search">
              <span>Buscar</span>
              <input type="search" placeholder="Nombre del cliente" value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
            </label>
            <ActiveSelect value={filter.active} onChange={(active) => setFilter({ ...filter, active })} />
          </>
        )}
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Cliente</th>
              <th scope="col">Contacto</th>
              <th scope="col">Dirección habitual</th>
              <th scope="col">Estado</th>
            </tr>
          </thead>
          <tbody>
            {list.items.map((customer) => (
              <tr key={customer.id} onClick={() => open(customer)}>
                <td>
                  <button type="button" className="row-link" onClick={(e) => { e.stopPropagation(); open(customer); }}>{customer.name}</button>
                  {customer.contactName && <span className="muted">{customer.contactName}</span>}
                </td>
                <td>
                  {customer.email && <div>{customer.email}</div>}
                  {customer.phone && <div className="nowrap">{customer.phone}</div>}
                  {!customer.email && !customer.phone && <span className="muted">Sin datos</span>}
                </td>
                <td>{customer.defaultLocation?.address ?? <span className="muted">Sin dirección</span>}</td>
                <td><ActiveTag isActive={customer.isActive} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </DirectoryPanel>
      {editing && <CustomerDialog customer={editing === 'new' ? null : editing} onSaved={saved} onClose={() => setEditing(null)} />}
    </main>
  );
};
