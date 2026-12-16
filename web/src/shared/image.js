// Shrinks a picture in the browser and returns a small JPEG data URL.
export function resizeImage(file, max = 480, square = false) {
  return new Promise((resolve, reject) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return reject(new Error('Use a PNG, JPG or WEBP image'))
    if (file.size > 8000000) return reject(new Error('Image must be under 8 MB'))
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const side = Math.min(img.width, img.height)
      const sw = square ? side : img.width
      const sh = square ? side : img.height
      const sx = square ? (img.width - side) / 2 : 0
      const sy = square ? (img.height - side) / 2 : 0
      const scale = Math.min(1, max / Math.max(sw, sh))
      const w = Math.round(sw * scale)
      const h = Math.round(sh * scale)
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h)
      resolve(canvas.toDataURL('image/jpeg', 0.82))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Cannot read this image')) }
    img.src = url
  })
}