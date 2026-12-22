import { defineConfig } from 'vite'
import { previewQR } from './qr/preview.mjs'
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'
import { createStickyNoteHandler } from './vps-radar/guestbook.mjs'

const rewriteCleanPageUrls = (req, _res, next) => {
  req.url = req.url?.replace(/^\/game\/draw-your-warrior\/?(?=\?|$)/, '/warrior.html')
  const cleanPage = (req.url || '').match(/^\/(portfolio|resume|game|qr)\/?(?:[?#].*)?$/)
  if (cleanPage) {
    req.url = req.url.replace(new RegExp(`^/${cleanPage[1]}/?`), `/${cleanPage[1]}.html`)
  }
  next()
}

function setup(server) {
  const dataDir = fileURLToPath(new URL('./vps-radar/data/', import.meta.url))
  mkdirSync(dataDir, { recursive: true })
  const notes = createStickyNoteHandler(dataDir + 'sticky-notes-preview.json')
  server.middlewares.use((req, res, next) => {
    if (req.url !== '/api/radar/sticky-notes') return next()
    notes(req, res, req.socket.remoteAddress).catch(next)
  })
  server.middlewares.use(previewQR)
  server.middlewares.use(rewriteCleanPageUrls)
  let api
  server.middlewares.use((req, res, next) => {
    if (req.url !== '/api/warrior') return next()
    api ??= import('./warrior/http.mjs').then(({ handler }) => handler(server.httpServer))
    api.then(handle => handle(req, res)).catch(next)
  })
}

const cleanPageRoutes = {
  name: 'clean-page-routes',
  configureServer: setup,
  configurePreviewServer: setup
}

export default defineConfig({
  plugins: [cleanPageRoutes],
  build: {
    rollupOptions: {
      input: {
        home: fileURLToPath(new URL('./index.html', import.meta.url)),
        qr: fileURLToPath(new URL('./qr.html', import.meta.url)),
        game: fileURLToPath(new URL('./game.html', import.meta.url)),
        warrior: fileURLToPath(new URL('./warrior.html', import.meta.url)),
        portfolio: fileURLToPath(new URL('./portfolio.html', import.meta.url)),
        resume: fileURLToPath(new URL('./resume.html', import.meta.url))
      }
    }
  }
})
