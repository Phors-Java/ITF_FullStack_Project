// Light / dark mode, shared by the top bar and the Settings page.
export const currentTheme = () => (localStorage.getItem('theme') === 'dark' ? 'dark' : 'light')

export function setTheme(theme) {
  localStorage.setItem('theme', theme)
  document.documentElement.setAttribute('data-bs-theme', theme)
  window.dispatchEvent(new Event('themechange'))
}