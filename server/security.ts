// Only this Mac and devices on the tailnet may open or save the editor.
import { networkInterfaces } from 'node:os'

const loopback = ['127.0.0.1', '::1']
// Tailscale gives every device an address in 100.64.0.0/10 (and fd7a:115c:a1e0::/48 for IPv6).
export function tailnetAddress(address: string) {
  const ip = address.replace(/^::ffff:/, '').toLowerCase()
  const octets = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(ip)
  if (octets) return +octets[1] === 100 && +octets[2] >= 64 && +octets[2] <= 127
  return ip.startsWith('fd7a:115c:a1e0:')
}
export function trustedAddress(address: string | undefined) {
  const ip = String(address ?? '').replace(/^::ffff:/, '')
  return loopback.includes(ip) || tailnetAddress(ip)
}
export function tailnetHost(interfaces = networkInterfaces()) {
  for (const list of Object.values(interfaces))
    for (const entry of list ?? [])
      if (entry.family === 'IPv4' && tailnetAddress(entry.address)) return entry.address
  return null
}
// Writes must come from a page served by this editor. This stops another website
// that the browser has open from reaching the API through DNS rebinding.
export function trustedOrigin(origin: string | undefined, host: string | undefined) {
  if (!origin) return false
  let url: URL
  try {
    url = new URL(origin)
  } catch {
    return false
  }
  if (url.host !== host) return false
  const name = url.hostname
  return ['localhost', '127.0.0.1', '[::1]'].includes(name) || tailnetAddress(name) || name.endsWith('.ts.net')
}
