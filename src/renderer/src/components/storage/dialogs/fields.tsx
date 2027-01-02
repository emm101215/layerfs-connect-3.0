// A labelled field in a dialog, with what is wrong with it or how to fill it in under it.
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react'

import { Field as ShadcnField, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'

interface FieldProps {
  id: string
  label: ReactNode
  hint?: ReactNode
  problem?: string | null
  children: ReactNode
}

export function Field({ id, label, hint, problem, children }: FieldProps) {
  const messageId = `${id}-message`
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        'aria-invalid': problem ? true : (children.props as Record<string, unknown>)['aria-invalid'],
        'aria-describedby': problem || hint ? messageId : (children.props as Record<string, unknown>)['aria-describedby'],
      })
    : children
  return (
    <ShadcnField className="flex min-w-0 flex-col gap-2" data-invalid={problem ? true : undefined}>
      <FieldLabel htmlFor={id} className="text-sm font-medium text-foreground">{label}</FieldLabel>
      {control}
      {problem ? <FieldError id={messageId} className="text-sm break-words">{problem}</FieldError> : hint ? <FieldDescription id={messageId} className="text-sm break-words text-muted-foreground">{hint}</FieldDescription> : null}
    </ShadcnField>
  )
}
