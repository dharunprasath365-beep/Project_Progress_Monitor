import { getInitials } from '../lib/constants'

const SIZES = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-9 w-9 text-xs',
  lg: 'h-11 w-11 text-sm',
  xl: 'h-14 w-14 text-base',
}

export default function Avatar({ user, size = 'md', className = '' }) {
  const color = user?.avatar_color || '#4F46E5'
  const sizeClass = SIZES[size] || SIZES.md
  return (
    <div
      title={user ? `${user.name} · ${user.role_title || ''}` : ''}
      style={{ backgroundColor: color }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-white select-none ${sizeClass} ${className}`}
    >
      {getInitials(user?.name)}
    </div>
  )
}
