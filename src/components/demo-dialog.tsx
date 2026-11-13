import { createContext, useContext, useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const Context = createContext<{ titleId: string; descriptionId: string; close: () => void } | null>(
  null,
);

// Native modal dialogs provide focus containment, Escape handling and focus restoration.
export function Dialog({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const closeRef = useRef(onOpenChange);
  closeRef.current = onOpenChange;
  useEffect(() => {
    if (!open) return;
    const element = ref.current;
    if (!element) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      previousFocus?.focus();
    };
  }, [open]);
  return (
    <Context.Provider value={{ titleId, descriptionId, close: () => closeRef.current(false) }}>
      <dialog
        ref={ref}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onCancel={(event) => {
          event.preventDefault();
          closeRef.current(false);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeRef.current(false);
        }}
        className="m-auto max-h-[92dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-800 shadow-2xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-sm"
      >
        {open && children}
      </dialog>
    </Context.Provider>
  );
}
export function DialogContent({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const context = useContext(Context)!;
  return (
    <div className={cn("relative space-y-5 p-5 sm:p-6", className)}>
      <button
        type="button"
        onClick={context.close}
        aria-label="Close dialog"
        className="absolute right-3 top-3 z-10 rounded-lg bg-white p-2 text-slate-500 hover:bg-slate-100"
      >
        <X className="h-4 w-4" />
      </button>
      {children}
    </div>
  );
}
export function DialogHeader({ children }: { children: ReactNode }) {
  return <div className="space-y-2 pr-7">{children}</div>;
}
export function DialogTitle({ children, className }: { children: ReactNode; className?: string }) {
  const context = useContext(Context)!;
  return (
    <h2 id={context.titleId} className={cn("text-lg font-semibold", className)}>
      {children}
    </h2>
  );
}
export function DialogDescription({ children }: { children: ReactNode }) {
  const context = useContext(Context)!;
  return (
    <p id={context.descriptionId} className="text-sm leading-6 text-slate-500">
      {children}
    </p>
  );
}
