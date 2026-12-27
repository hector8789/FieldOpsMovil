import { useState } from 'react';

import type { MockControls } from '../services/createServices';
import { Banner } from './Banner';

/** Deja claro que los datos no son reales y permite cortar la red para mostrar los reintentos. */
export function MockBanner({ mock }: { mock: MockControls }) {
  const [online, setOnline] = useState(mock.isOnline());

  const toggle = () => {
    mock.setOnline(!online);
    setOnline(!online);
  };

  return (
    <Banner
      tone="info"
      message={online ? 'Datos simulados' : 'Datos simulados, sin conexión'}
      actionLabel={online ? 'Cortar la red' : 'Volver a conectar'}
      onAction={toggle}
    />
  );
}
