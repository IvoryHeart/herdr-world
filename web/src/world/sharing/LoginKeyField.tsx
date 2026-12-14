/**
 * A person's own public SSH login key. World never reads a key from this
 * computer: the person pastes the public half, and their SSH agent keeps
 * the private one.
 */
export function LoginKeyField({
  value,
  problem,
  disabled,
  onChange,
}: {
  value: string;
  problem?: string | undefined;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="form-field" data-field="login-key">
      <span>Your public SSH key</span>
      <textarea
        rows={3}
        aria-label="Your public SSH key"
        aria-invalid={problem ? true : undefined}
        value={value}
        placeholder="ssh-ed25519 AAAA…"
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
      {problem ? (
        <small className="modal-error" role="alert">
          {problem}
        </small>
      ) : null}
      <small>
        The line in a file ending in .pub. Your SSH agent must hold the matching
        private key; World never asks for it.
      </small>
    </label>
  );
}
