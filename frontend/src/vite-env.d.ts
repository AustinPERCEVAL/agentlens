/// <reference types="vite/client" />

declare module 'virtual:eval-report' {
  import type { EvalReport } from './lib/evals'
  const report: EvalReport | null
  export default report
}
