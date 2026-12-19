import { motion } from 'framer-motion'

export function GlassPanel({
  children,
  className = '',
  hover = false,
  as = 'div',
  ...props
}) {
  const Component = motion[as] || motion.div
  return (
    <Component
      className={`glass-panel rounded-2xl ${hover ? 'glass-panel-hover' : ''} ${className}`}
      whileHover={hover ? { y: -2, transition: { duration: 0.2, ease: 'easeOut' } } : undefined}
      {...props}
    >
      {children}
    </Component>
  )
}
