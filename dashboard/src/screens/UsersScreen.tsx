import { useMemo, useState } from 'react';
import { CredentialsDialog } from '../components/CredentialsDialog';
import { ActiveSelect, ActiveTag, DirectoryPanel, toIsActive, type ActiveFilter } from '../components/DirectoryPanel';
import { EditUserDialog } from '../components/EditUserDialog';
import { Icon } from '../components/Icon';
import { NewUserDialog, type Credentials } from '../components/NewUserDialog';
import type { Role, UserFieldsFragment, UsersQueryVariables } from '../graphql/generated/graphql';
import { USERS } from '../graphql/operations';
import { useDebounced } from '../hooks/useDebounced';
import { PAGE_SIZE, usePagedList } from '../hooks/usePagedList';
import { ROLE_LABEL, ROLES } from '../lib/labels';

const INITIAL = { search: '', role: 'ALL' as Role | 'ALL', active: 'ACTIVE' as ActiveFilter };

export const UsersScreen = ({ viewerId }: { viewerId: string }) => {
  const [filter, setFilter] = useState(INITIAL);
  /** Usuario en edición, 'new' para un alta o null si no hay diálogo. */
  const [editing, setEditing] = useState<UserFieldsFragment | 'new' | null>(null);
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [message, setMessage] = useState('');
  const search = useDebounced(filter.search, 300).trim();
  const variables = useMemo((): UsersQueryVariables => ({
    first: PAGE_SIZE,
    filter: {
      ...toIsActive(filter.active),
      ...(filter.role !== 'ALL' && { role: filter.role }),
      ...(search.length >= 2 && { search }),
    },
  }), [filter.active, filter.role, search]);
  const list = usePagedList(USERS, variables, (data) => data.users);

  const finish = (text: string): void => {
    setMessage(text);
    setEditing(null);
    void list.revalidate().catch(() => undefined);
  };
  const open = (target: UserFieldsFragment | 'new'): void => { setMessage(''); setEditing(target); };

  return (
    <main>
      <div className="page-head">
        <h1>Usuarios</h1>
        <button type="button" className="button button-primary" onClick={() => open('new')}>
          <Icon name="plus" />
          Nuevo usuario
        </button>
      </div>
      <p className="saved" role="status">{message}</p>
      <DirectoryPanel
        list={list}
        emptyText="Ningún usuario coincide con estos filtros."
        onClearFilters={() => setFilter({ ...INITIAL, active: 'ALL' })}
        filters={(
          <>
            <label className="filter-search">
              <span>Buscar</span>
              <input type="search" placeholder="Nombre o correo" value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
            </label>
            <label>
              <span>Rol</span>
              <select value={filter.role} onChange={(e) => setFilter({ ...filter, role: e.target.value as Role | 'ALL' })}>
                <option value="ALL">Todos</option>
                {ROLES.map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
              </select>
            </label>
            <ActiveSelect value={filter.active} onChange={(active) => setFilter({ ...filter, active })} />
          </>
        )}
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Usuario</th>
              <th scope="col">Rol</th>
              <th scope="col">Teléfono</th>
              <th scope="col">Estado</th>
            </tr>
          </thead>
          <tbody>
            {list.items.map((user) => (
              <tr key={user.id} onClick={() => open(user)}>
                <td>
                  <button type="button" className="row-link" onClick={(e) => { e.stopPropagation(); open(user); }}>{user.fullName}</button>
                  <span className="muted">{user.email}</span>
                </td>
                <td>
                  {ROLE_LABEL[user.role]}
                  {user.customer && <div className="muted">{user.customer.name}</div>}
                </td>
                <td className="nowrap">{user.phone ?? <span className="muted">Sin teléfono</span>}</td>
                <td><ActiveTag isActive={user.isActive} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </DirectoryPanel>
      {editing === 'new' && (
        <NewUserDialog
          onCreated={(created) => { setCredentials(created); finish(`Se creó la cuenta de ${created.fullName}.`); }}
          onClose={() => setEditing(null)}
        />
      )}
      {editing && editing !== 'new' && (
        <EditUserDialog
          user={editing}
          isSelf={editing.id === viewerId}
          onSaved={(name) => finish(`Se guardaron los cambios de ${name}.`)}
          onClose={() => setEditing(null)}
        />
      )}
      {credentials && <CredentialsDialog credentials={credentials} onClose={() => setCredentials(null)} />}
    </main>
  );
};
