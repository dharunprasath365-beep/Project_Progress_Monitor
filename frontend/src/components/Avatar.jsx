import { useEffect, useState } from 'react'
import { resolveAssetUrl } from '../lib/api'
import { getInitials } from '../lib/constants'

const SIZES = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-9 w-9 text-xs',
  lg: 'h-11 w-11 text-sm',
  xl: 'h-14 w-14 text-base',
}

export default function Avatar({ user, size = 'md', className = '' }) {
  const [imgFailed, setImgFailed] = useState(false)
  const resolvedSrc = resolveAssetUrl(user?.avatar_url)

  useEffect(() => {
    setImgFailed(false)
  }, [resolvedSrc])

  const color = user?.avatar_color || '#4F46E5'
  const sizeClass = SIZES[size] || SIZES.md
  const title = user ? `${user.name}${user.role_title ? ` · ${user.role_title}` : ''}` : ''

  if (resolvedSrc && !imgFailed) {
    return (
      <img
        src={resolvedSrc}
        alt={user.name || 'Teammate'}
        title={title}
        onError={() => setImgFailed(true)}
        className={`inline-block shrink-0 rounded-full object-cover ring-2 ring-white bg-slate-200 select-none ${sizeClass} ${className}`}
        referrerPolicy="no-referrer"
      />
    )
  }

  return (
    <div
      title={title}
      style={{ backgroundColor: color }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-white select-none ${sizeClass} ${className}`}
    >
      {getInitials(user?.name)}
    </div>
  )
}
