import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { parse } from 'yaml'

// The Evaluations page shows the committed eval baseline. It is bundled at
// build time from ../evals (in Docker, compose passes it in as the extra
// build context "evals"). If the files are missing the page says so.
const EVALS_DIR = path.resolve(__dirname, process.env.EVALS_DIR ?? '../evals')
const VIRTUAL_ID = 'virtual:eval-report'

function evalReport(): Plugin {
  return {
    name: 'agentlens-eval-report',
    resolveId(id) {
      return id === VIRTUAL_ID ? '\0' + VIRTUAL_ID : undefined
    },
    load(id) {
      if (id !== '\0' + VIRTUAL_ID) return undefined

      const baselinePath = path.join(EVALS_DIR, 'baseline.json')
      const datasetPath = path.join(EVALS_DIR, 'datasets', 'support_core.yaml')
      this.addWatchFile(baselinePath)
      this.addWatchFile(datasetPath)

      if (!fs.existsSync(baselinePath)) {
        return 'export default null'
      }

      const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'))
      const dataset = fs.existsSync(datasetPath)
        ? parse(fs.readFileSync(datasetPath, 'utf8'))
        : { cases: [] }

      return 'export default ' + JSON.stringify({ baseline, dataset })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), evalReport()],
})
