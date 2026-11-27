import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CheckCircleIcon, ExclamationCircleIcon, XMarkIcon } from '@heroicons/react/24/outline';

// App-wide feedback toasts ("Aksi tersimpan", "Event dihapus", …). Any panel
// calls useToast().success(msg) / .error(msg) after a save; toasts stack in
// the top-right corner so they never collide with the bottom-right Toast
// used for test results or with the update banner.
const ToastContext = createContext(null);

const DURATION_MS = 3000;
const MAX_VISIBLE = 4;

export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([]);
    const nextId = useRef(1);

    const dismiss = useCallback((id) => {
        setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, []);

    const show = useCallback(
        (type, message) => {
            if (!message) return;
            const id = nextId.current++;
            setToasts((prev) => [...prev, { id, type, message }].slice(-MAX_VISIBLE));
            setTimeout(() => dismiss(id), DURATION_MS);
        },
        [dismiss],
    );

    const api = useMemo(
        () => ({
            success: (message) => show('success', message),
            error: (message) => show('error', message),
        }),
        [show],
    );

    return (
        <ToastContext.Provider value={api}>
            {children}
            <div className="pointer-events-none fixed right-6 top-6 z-[70] flex w-full max-w-sm flex-col gap-2" aria-live="polite">
                {toasts.map((toast) => {
                    const isError = toast.type === 'error';
                    const Icon = isError ? ExclamationCircleIcon : CheckCircleIcon;

                    return (
                        <div
                            key={toast.id}
                            role={isError ? 'alert' : 'status'}
                            className="pointer-events-auto flex items-start gap-3 rounded-xl border border-border bg-surface p-3 text-sm shadow-lg"
                        >
                            <Icon className={`h-5 w-5 shrink-0 ${isError ? 'text-primary-600' : 'text-green-600'}`} />
                            <p className="min-w-0 flex-1 break-words text-text">{toast.message}</p>
                            <button type="button" onClick={() => dismiss(toast.id)} className="shrink-0 text-text-muted hover:text-text">
                                <XMarkIcon className="h-4 w-4" />
                            </button>
                        </div>
                    );
                })}
            </div>
        </ToastContext.Provider>
    );
}

export function useToast() {
    const context = useContext(ToastContext);
    if (!context) throw new Error('useToast must be used inside <ToastProvider>.');
    return context;
}

// Runs an async mutation and reports the outcome as a toast. Errors are
// re-thrown so callers that already show inline errors keep working.
export async function withToast(toast, promiseOrFn, successMessage, errorFallback) {
    try {
        const result = await (typeof promiseOrFn === 'function' ? promiseOrFn() : promiseOrFn);
        toast.success(successMessage);
        return result;
    } catch (error) {
        toast.error(cleanIpcMessage(error) || errorFallback);
        throw error;
    }
}

function cleanIpcMessage(error) {
    const raw = error?.message || '';
    const match = raw.match(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?([\s\S]*)$/);
    return (match ? match[1] : raw).trim();
}
