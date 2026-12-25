/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useId, type ComponentProps, type ReactNode } from 'react'

import { PasswordInput } from '@/components/password-input'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PopoverContent } from '@/components/ui/popover'
import { SelectContent } from '@/components/ui/select'
import { cn } from '@/lib/utils'

/** Class for any portaled popup that should carry the fridge palette and skin. */
export const FRIDGE_LAYER = 'fridge-layer'

type FieldProps = {
  label: ReactNode
  /** id of the control; generated when omitted and passed to children(id). */
  id?: string
  /** Right side of the label row (e.g. a "Forgot password?" link). */
  aside?: ReactNode
  hint?: ReactNode
  error?: ReactNode
  className?: string
  children: ReactNode | ((id: string) => ReactNode)
}

/**
 * Label + control + hint/error, for controls outside React Hook Form.
 * (RHF forms keep FormItem / FormLabel / FormMessage; the scope skins them.)
 */
export function Field(props: FieldProps) {
  const autoId = useId()
  const id = props.id ?? autoId
  return (
    <div className={cn('fz-field', props.className)}>
      <div className='flex items-center justify-between gap-3'>
        <Label htmlFor={id}>{props.label}</Label>
        {props.aside}
      </div>
      {typeof props.children === 'function'
        ? props.children(id)
        : props.children}
      {props.hint && <p className='fz-hint'>{props.hint}</p>}
      {props.error && (
        <p role='alert' className='fz-error'>
          {props.error}
        </p>
      )}
    </div>
  )
}

type FridgeInputProps = ComponentProps<typeof Input> & {
  /** Monospace, bold: keys, codes, generated passwords. */
  mono?: boolean
}

/** The project Input; in a fridge scope it is drawn as an ink-outlined slot. */
export function FridgeInput({ mono, className, ...rest }: FridgeInputProps) {
  return <Input {...rest} className={cn(mono && 'fz-mono', className)} />
}

/** The project PasswordInput (show/hide toggle kept), fridge-skinned in scope. */
export function FridgePasswordInput(
  props: ComponentProps<typeof PasswordInput>
) {
  return <PasswordInput {...props} />
}

type FridgeCheckboxProps = ComponentProps<typeof Checkbox> & {
  /** Label content; renders the dashed consent box around box + label. */
  children?: ReactNode
  boxClassName?: string
}

/** The project Checkbox; with children it renders as a dashed consent row. */
export function FridgeCheckbox({
  children,
  boxClassName,
  id,
  ...rest
}: FridgeCheckboxProps) {
  const autoId = useId()
  const checkboxId = id ?? autoId
  if (!children) return <Checkbox id={checkboxId} {...rest} />
  return (
    <div className={cn('fz-check', boxClassName)}>
      <Checkbox id={checkboxId} {...rest} />
      <Label
        htmlFor={checkboxId}
        className='block text-left text-[13px] leading-[1.55] font-normal tracking-normal'
      >
        {children}
      </Label>
    </div>
  )
}

/** SelectContent rendered in the fridge layer (it is portaled out of the page scope). */
export function FridgeSelectContent({
  className,
  ...rest
}: ComponentProps<typeof SelectContent>) {
  return <SelectContent {...rest} className={cn(FRIDGE_LAYER, className)} />
}

/** PopoverContent rendered in the fridge layer. */
export function FridgePopoverContent({
  className,
  ...rest
}: ComponentProps<typeof PopoverContent>) {
  return <PopoverContent {...rest} className={cn(FRIDGE_LAYER, className)} />
}
