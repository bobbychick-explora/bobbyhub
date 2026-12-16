export class ImportError extends Error {}

const cifraHosts = new Set(['www.cifraclub.com.br', 'cifraclub.com.br', 'www.cifraclub.com', 'cifraclub.com'])

export function chartSite(url: URL) {
  return cifraHosts.has(url.host) ? 'Cifra Club' : 'Ultimate Guitar'
}

export function chartUrl(input: string) {
  let url: URL
  try {
    if (input.length > 2048) throw new Error()
    url = new URL(input)
  } catch {
    throw new ImportError('Paste a public Cifra Club or Ultimate Guitar link.')
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new ImportError('Paste a public HTTPS chart link.')
  }
  if (cifraHosts.has(url.host)) {
    if (!/^\/[a-z0-9_-]+\/[a-z0-9_-]+(?:\/[a-z0-9_-]+\.html|\/?)$/i.test(url.pathname)) {
      throw new ImportError('Paste a Cifra Club song or arrangement link.')
    }
    url.search = ''
    url.hash = ''
    return url
  }
  if (url.host !== 'tabs.ultimate-guitar.com') {
    throw new ImportError('Paste a public Cifra Club or Ultimate Guitar link.')
  }
  if (['transpose', 'simplified', 'is_ukulele', 'flats'].some(key => {
    const value = url.searchParams.get(key)
    return value !== null && value !== '' && value !== '0'
  })) {
    throw new ImportError('Use Import PDF to keep this link’s chord or instrument settings.')
  }
  if (/^\/tab\/[^/]+\/[^/]+-\d+\/?$/.test(url.pathname)) return new URL(url.pathname, url.origin)
  const id = url.searchParams.get('id')
  if (url.pathname === '/tab/print' && id && /^\d{1,12}$/.test(id)) {
    return new URL(`/tab/print?id=${id}`, url.origin)
  }
  throw new ImportError('Paste a public Ultimate Guitar Chords or print link.')
}
