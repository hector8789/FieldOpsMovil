import { useState } from 'react';
import { Notice } from '../components/Notice';

interface Props {
  error: string | null;
  signingIn: boolean;
  onSignIn: (email: string, password: string) => Promise<void>;
}

export const LoginScreen = ({ error, signingIn, onSignIn }: Props) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return (
    <main className="login">
      <form onSubmit={(e) => { e.preventDefault(); void onSignIn(email, password); }}>
        <p className="brand">FieldOps</p>
        <h1>Panel de operaciones</h1>
        {error && <Notice message={error} />}
        <label>
          <span>Correo</span>
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          <span>Contraseña</span>
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button type="submit" className="button button-primary" disabled={signingIn}>
          {signingIn ? 'Entrando' : 'Entrar'}
        </button>
      </form>
    </main>
  );
};
