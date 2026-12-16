const KEY = 'token'

export const getToken = () => localStorage.getItem(KEY) || sessionStorage.getItem(KEY)

export function clearToken() {
  localStorage.removeItem(KEY)
  sessionStorage.removeItem(KEY)
}

// remember = true keeps the login after the browser closes; false ends it with the tab/browser.
export function setToken(token, remember) {
  clearToken()
  ;(remember ? localStorage : sessionStorage).setItem(KEY, token)
}

export const savedEmail = () => localStorage.getItem('remember_email') || ''

export function forgetFace() {
  ['remember_email', 'remember_name', 'remember_avatar'].forEach(k => localStorage.removeItem(k))
}