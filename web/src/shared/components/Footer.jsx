import { useEffect, useRef, useState } from 'react'
import { branding } from '../theme/branding'

const PIXELS_PER_SECOND = { slow: 45, normal: 80, fast: 130 }

export default function Footer() {
  const [b, setB] = useState({ ...branding })
  const [seconds, setSeconds] = useState(30)
  const first = useRef(null)

  useEffect(() => {
    const update = () => setB({ ...branding })
    window.addEventListener('branding', update)
    update()
    return () => window.removeEventListener('branding', update)
  }, [])

  const text = (b.footer_text || '').trim()
  const visible = b.footer_enabled !== '0' && text !== ''

  useEffect(() => {
    const measure = () => {
      if (first.current) setSeconds(Math.max(8, first.current.offsetWidth / (PIXELS_PER_SECOND[b.footer_speed] || PIXELS_PER_SECOND.normal)))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [text, b.footer_speed, visible])

  if (!visible) return null

  return (
    <footer className="app-footer" role="contentinfo">
      <div className="marquee" title={text}>
        <div className="marquee-track" style={{ '--dur': `${seconds}s` }}>
          <span className="marquee-item" ref={first}>{text}</span>
          <span className="marquee-item" aria-hidden="true">{text}</span>
        </div>
      </div>
    </footer>
  )
}