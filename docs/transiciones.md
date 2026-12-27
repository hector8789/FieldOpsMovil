# Transiciones de estatus

## changeOrderStatus

| Desde | Hacia | Quién | Nota |
|---|---|---|---|
| ASSIGNED | EN_ROUTE | Técnico asignado, Admin | Opcional |
| ASSIGNED | IN_PROGRESS | Técnico asignado, Admin | Opcional |
| EN_ROUTE | IN_PROGRESS | Técnico asignado, Admin | Opcional |
| IN_PROGRESS | ON_HOLD | Técnico asignado, Admin | Obligatoria |
| IN_PROGRESS | COMPLETED | Técnico asignado, Admin | Obligatoria |
| ON_HOLD | IN_PROGRESS | Técnico asignado, Admin | Opcional |
| COMPLETED | IN_PROGRESS (reabrir) | Admin | Obligatoria |
| NEW | CANCELLED | Admin, Cliente | Obligatoria |
| ASSIGNED, EN_ROUTE, IN_PROGRESS, ON_HOLD | CANCELLED | Admin | Obligatoria |

CANCELLED es final. Cualquier otro par responde INVALID_TRANSITION. Si el par existe pero no para ese rol, responde FORBIDDEN.

Orden de las comprobaciones:
1. La orden está al alcance del usuario. Si no, NOT_FOUND.
2. El destino no es NEW ni ASSIGNED. Si lo es, BAD_USER_INPUT.
3. La orden ya está en el destino: se devuelve igual, sin evento (reintento seguro).
4. `expectedVersion` coincide. Si no, VERSION_CONFLICT.
5. La transición existe y el rol puede hacerla.
6. La nota viene cuando es obligatoria. Si no, BAD_USER_INPUT.

Efectos: al entrar por primera vez a IN_PROGRESS se llena startedAt. Al entrar a COMPLETED se llena completedAt, y al reabrir se borra. Para reabrir, el técnico asignado debe seguir activo; si no, CONFLICT.

## assignTechnician (solo Admin)

| Desde | Con técnico | Con null |
|---|---|---|
| NEW | ASSIGNED | Sin cambio, sin evento |
| ASSIGNED, EN_ROUTE, ON_HOLD | ASSIGNED | NEW |
| IN_PROGRESS, COMPLETED, CANCELLED | INVALID_TRANSITION | INVALID_TRANSITION |

El técnico debe estar activo, tener rol TECHNICIAN y ser de la misma empresa. Si ya es el técnico y la orden está en ASSIGNED, se devuelve igual, sin evento.
