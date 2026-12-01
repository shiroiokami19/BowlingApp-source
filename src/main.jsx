import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { applySettings, loadSettings } from './settings.js'
import { bootCheck } from './liveupdate.js'
import './index.css'

applySettings(loadSettings())
bootCheck().catch(() => { /* démarrage normal même si la mise à jour Android échoue */ })

// Dernier filet de sécurité : une erreur imprévue affiche un écran de secours
// au lieu d'une page blanche (les données enregistrées restent intactes).
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-slate-900 border border-rose-800 rounded-2xl p-6 space-y-4">
          <h1 className="text-xl font-bold text-white">Un problème est survenu</h1>
          <p className="text-sm text-slate-300">
            L'application n'a pas pu afficher cet écran. Vos scores enregistrés ne sont pas perdus.
          </p>
          <pre className="text-xs text-rose-300 bg-slate-950 rounded-lg p-3 overflow-auto max-h-40 whitespace-pre-wrap">
            {String((this.state.error && this.state.error.message) || this.state.error)}
          </pre>
          <button
            onClick={() => window.location.reload()}
            className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 rounded-xl transition"
          >
            Recharger l'application
          </button>
        </div>
      </div>
    )
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
)

// PC : confirme que cette version a bien démarré (sinon retour automatique à la version intégrée)
setTimeout(() => {
  const root = document.getElementById('root')
  if (window.desktop && root && root.children.length) window.desktop.bootOk()
}, 2500)
