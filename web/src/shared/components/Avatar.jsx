export default function Avatar({ src, name = '', size = 36 }) {
  const style = { width: size, height: size, fontSize: size * 0.42 }
  if (src) return <img src={src} alt={name} className="avatar" style={{ ...style, objectFit: 'cover' }} />
  return <span className="avatar" style={style}>{name?.[0]?.toUpperCase()}</span>
}