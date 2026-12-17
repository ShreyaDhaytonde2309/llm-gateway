import { useState, type SubmitEvent } from 'react';

interface Props {
  rejected: boolean;
  onSubmit: (token: string) => void;
}

export function LoginForm({ rejected, onSubmit }: Props) {
  const [value, setValue] = useState('');

  function handleSubmit(event: SubmitEvent<HTMLFormElement>): void {
    event.preventDefault();

    const token = value.trim();

    if (token !== '') {
      onSubmit(token);
    }
  }

  return (
    <main className="login">
      <form className="card login-card" onSubmit={handleSubmit}>
        <h1>LLM Gateway</h1>
        <p className="muted">Enter the admin token to view usage. It is kept for this tab only.</p>
        <label htmlFor="admin-token">Admin token</label>
        <input
          id="admin-token"
          type="password"
          autoComplete="off"
          value={value}
          aria-invalid={rejected}
          aria-describedby={rejected ? 'token-error' : undefined}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
        {rejected && (
          <p id="token-error" className="error-text" role="alert">
            The gateway rejected this token.
          </p>
        )}
        <button type="submit" className="button primary" disabled={value.trim() === ''}>
          View usage
        </button>
      </form>
    </main>
  );
}
