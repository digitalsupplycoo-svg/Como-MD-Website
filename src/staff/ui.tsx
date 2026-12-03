import { useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';

export const ink = '#191919';
export const blue = '#2F56B4';

const btn = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors duration-200 disabled:opacity-50 disabled:pointer-events-none';
const variants = {
  primary: 'bg-[#191919] text-white hover:bg-[#191919]/90',
  secondary: 'border border-gray-300 bg-white text-[#191919] hover:bg-[#F4F3F3]',
  danger: 'bg-red-700 text-white hover:bg-red-800',
  ghost: 'text-[#191919]/80 hover:bg-black/5',
};

export function Button({
  variant = 'primary',
  small,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants; small?: boolean }) {
  return <button type="button" {...rest} className={`${btn} ${variants[variant]} ${small ? '!px-3 !py-1.5 !text-[13px]' : ''} ${className}`} />;
}

const field = 'block w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-[#191919] placeholder:text-[#191919]/35 focus:border-[#191919] focus:outline-none focus:ring-1 focus:ring-[#191919] disabled:bg-[#F4F3F3]';

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-[#191919]">{label}</span>
      <span className="mt-1.5 block">{children}</span>
      {hint && !error && <span className="mt-1 block text-xs text-[#191919]/50">{hint}</span>}
      {error && <span className="mt-1 block text-sm text-red-700">{error}</span>}
    </label>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  const isPassword = props.type === 'password';
  const input = <input {...props} type={isPassword && shown ? 'text' : props.type} className={`${field} ${isPassword ? 'pr-11' : ''} ${props.className ?? ''}`} />;
  if (!isPassword) return input;
  return (
    <span className="relative block">
      {input}
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? 'Hide password' : 'Show password'}
        aria-pressed={shown}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center text-[#191919]/55 hover:text-[#191919]"
      >
        {shown ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
      </button>
    </span>
  );
}
export const Select = (props: SelectHTMLAttributes<HTMLSelectElement>) => <select {...props} className={`${field} ${props.className ?? ''}`} />;

const tones = {
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  red: 'bg-red-50 text-red-800 ring-red-600/20',
  gray: 'bg-gray-100 text-gray-700 ring-gray-500/20',
  blue: 'bg-blue-50 text-[#2F56B4] ring-blue-600/20',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/20',
};

export const Badge = ({ tone = 'gray', children }: { tone?: keyof typeof tones; children: ReactNode }) => (
  <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${tones[tone]}`}>{children}</span>
);

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <div className={`rounded-xl border border-gray-200 bg-white shadow-sm ${className}`}>{children}</div>
);

export const ErrorNote = ({ children }: { children?: ReactNode }) =>
  children ? (
    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
      {children}
    </p>
  ) : null;

/** Native <dialog>: focus is trapped, Esc closes it, and the page behind is inert. */
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={`w-[calc(100%-2rem)] ${wide ? 'max-w-2xl' : 'max-w-md'} rounded-xl border border-gray-200 p-0 shadow-xl backdrop:bg-black/40`}
    >
      <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
        <h2 className="text-base font-semibold text-[#191919]">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-lg hover:bg-black/5">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="max-h-[75svh] overflow-y-auto p-5">{children}</div>
    </dialog>
  );
}

/** Value that updates only after the user stops typing. */
export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export const Spinner = ({ label = 'Loading…' }: { label?: string }) => (
  <p role="status" className="py-10 text-center text-sm text-[#191919]/55">
    {label}
  </p>
);

export const roleTone = (key: string) => (key === 'super_admin' ? 'blue' : key === 'admin' ? 'amber' : 'gray') as keyof typeof tones;
