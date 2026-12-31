import { AlertDialog } from 'radix-ui'

import type { ReactElement, ReactNode } from 'react'

/**
 * Asks before something that cannot be undone. Wrap the button that starts it:
 * the dialog opens on click, and focus goes back to that button on closing.
 */
export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  children,
}: {
  trigger: ReactElement
  title: string
  description: string
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  children?: ReactNode
}) {
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-ink/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto border border-lilac-line border-t-gold bg-white p-6 shadow-lg data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0">
          <AlertDialog.Title className="font-serif text-3xl font-semibold text-plum">
            {title}
          </AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-ink-muted">
            {description}
          </AlertDialog.Description>
          {children}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
            <AlertDialog.Action
              className="btn border-destructive bg-destructive text-white hover:bg-destructive/90 sm:flex-1"
              onClick={onConfirm}
            >
              {confirmLabel}
            </AlertDialog.Action>
            <AlertDialog.Cancel className="btn btn-outline sm:flex-1">
              {cancelLabel}
            </AlertDialog.Cancel>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
