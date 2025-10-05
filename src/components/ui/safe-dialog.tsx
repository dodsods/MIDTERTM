import { forwardRef, type ReactNode, type ComponentProps, type MouseEvent, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { Dialog, DialogContent } from './dialog';

type SafeDialogProps = ComponentProps<typeof Dialog> & {
  children: ReactNode;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
};

type SafeDialogContentProps = ComponentProps<typeof DialogContent>;

const createDialogHandlers = (setIsOpen: (open: boolean) => void) => ({
  // Use `any` for event parameter types because the underlying Radix event
  // types may differ between versions and cause incompatible signatures.
  onInteractOutside: (e: any) => e?.preventDefault?.(),
  onPointerDownOutside: (e: any) => e?.preventDefault?.(),
  onEscapeKeyDown: (e: any) => e?.preventDefault?.(),
  onOpenAutoFocus: (e: any) => e?.preventDefault?.(),
  onOpenChange: (open: boolean) => setIsOpen(open)
});

export const SafeDialog = forwardRef<HTMLDivElement, SafeDialogProps>(
  ({ children, isOpen, setIsOpen, ...props }, ref) => (
    <Dialog 
      open={isOpen} 
      modal 
      onOpenChange={(open: boolean) => setIsOpen(open)}
      {...props}
    >
      {children}
    </Dialog>
  )
);
SafeDialog.displayName = 'SafeDialog';

export const SafeDialogContent = forwardRef<HTMLDivElement, SafeDialogContentProps>(
  ({ children, ...props }, ref) => {
    // Some DialogContent prop shapes may not include onOpenChange; read defensively.
    const onOpenChange = ((props as any).onOpenChange as ((open: boolean) => void) | undefined) ?? (() => {});

    return (
      <DialogContent 
        ref={ref}
        {...createDialogHandlers(onOpenChange)}
        {...props}
      >
        {children}
      </DialogContent>
    );
  }
);
SafeDialogContent.displayName = 'SafeDialogContent';